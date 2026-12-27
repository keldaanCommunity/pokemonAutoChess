import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  drawFourPointStar,
  findPokemonAt,
  getPokemonAnchors,
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Tyranitar's Shoot sprite at natural speed (1/36 s frame units): it rears
// back, then lunges into its roar on frame 3. The rings close on the lunge.
const SPRITE_DURATION = 30 * DURATION_UNIT_MS
const SPRITE_LUNGE = 11 * DURATION_UNIT_MS
const AFTERMATH = 550

const SLATE = 0x9aa0bc
const SLATE_DARK = 0x1e2030
const LAVENDER = 0xb8a8f0
const LAVENDER_PALE = 0xdcd4ff
const LAVENDER_DEEP = 0x7c68d0
const VIOLET_TINT = 0x4a2a8a
const NAVY = 0x22224e
const WHITE = 0xffffff

// Closing rings, as fractions of the contact time.
const RING_TEETH = 22
const OUTER_START = 1.7
const INNER_DELAY = 0.15
const INNER_START = 1.3
const RING_END_SCALE = 0.15

// Contact star.
const STAR_POINTS = 10
const STAR_POP = 60
const STAR_HOLD = 70
const STAR_END = 220

// Target tint: peak within 60 ms, gone by 280 ms after contact.
const TINT_PEAK = 60
const TINT_END = 280
const TINT_ALPHA = 0.5

// Dark stars scattering up and out.
const SPECK_COUNT = 7
const SPECK_START = 50
const SPECK_LIFE: [number, number] = [380, 480]

interface Speck {
  start: number
  life: number
  angle: number
  reach: number
  size: number
}

function drawZigzagRing(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  rotation: number,
  color: number,
  outline: number,
  alpha: number
) {
  if (alpha <= 0 || radius <= 1) return
  const amplitude = Math.min(6, radius * 0.2)
  const points: Phaser.Math.Vector2[] = []
  for (let index = 0; index < RING_TEETH * 2; index++) {
    const angle = rotation + (index * Math.PI) / RING_TEETH
    const r = index % 2 === 0 ? radius : radius - amplitude
    points.push(
      new Phaser.Math.Vector2(
        Math.round((x + Math.cos(angle) * r) / 2) * 2,
        Math.round((y + Math.sin(angle) * r) / 2) * 2
      )
    )
  }
  // A dark rim keeps the ring readable on pale and dark maps alike.
  graphics.lineStyle(6, outline, alpha * alpha * 0.8)
  graphics.strokePoints(points, true, true)
  graphics.lineStyle(3, color, alpha)
  graphics.strokePoints(points, true, true)
}

function drawSpikyStar(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  rotation: number,
  alpha: number,
  flash: number
) {
  if (alpha <= 0 || radius <= 1) return
  const star = (outer: number, inner: number) =>
    Array.from({ length: STAR_POINTS * 2 }, (_, index) => {
      const angle = rotation + (index * Math.PI) / STAR_POINTS
      const r = index % 2 === 0 ? outer : inner
      return new Phaser.Math.Vector2(
        x + Math.cos(angle) * r,
        y + Math.sin(angle) * r
      )
    })
  graphics.fillStyle(LAVENDER_DEEP, alpha)
  graphics.fillPoints(star(radius + 2, radius * 0.55 + 2), true)
  graphics.fillStyle(LAVENDER_PALE, alpha)
  graphics.fillPoints(star(radius, radius * 0.55), true)
  graphics.fillStyle(WHITE, alpha * Math.max(0.6, flash))
  graphics.fillCircle(x, y, radius * 0.38)
}

function drawSpeck(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number
) {
  // An eight-point star: two four-point stars, the diagonal one shorter.
  drawFourPointStar(graphics, x, y, size + 2.5, LAVENDER, alpha)
  drawFourPointStar(graphics, x, y, size, NAVY, alpha)
  graphics.save()
  graphics.translateCanvas(x, y)
  graphics.rotateCanvas(Math.PI / 4)
  drawFourPointStar(graphics, 0, 0, size * 0.7, NAVY, alpha)
  graphics.restore()
}

export const pursuitAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  pokemonsOnBoard,
  targetX,
  targetY,
  flip,
  delay = 0
}) => {
  if (!isBoardCell(targetX, targetY)) return
  const [targetCellX, targetCellY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
  const caster = isBoardCell(positionX, positionY)
    ? findPokemonAt(pokemonsOnBoard, positionX, positionY)
    : undefined
  const target = findPokemonAt(pokemonsOnBoard, targetX, targetY)
  const fallback = { x: targetCellX, y: targetCellY }
  // Contact on the caster's lunge, compressed like its sprite.
  const [contact] = getSpriteFrameTimes(
    caster,
    Ability.PURSUIT,
    SPRITE_DURATION,
    [SPRITE_LUNGE]
  )

  const ringRotation = Phaser.Math.FloatBetween(0, Math.PI * 2)
  const ringSpin = Phaser.Math.FloatBetween(0.8, 1.2)
  const starRotation = Phaser.Math.FloatBetween(0, Math.PI * 2)
  const specks: Speck[] = Array.from({ length: SPECK_COUNT }, (_, index) => ({
    start: SPECK_START + index * 22 + Phaser.Math.FloatBetween(0, 15),
    life: Phaser.Math.FloatBetween(...SPECK_LIFE),
    // Fan upward, from upper-left to upper-right.
    angle:
      -Math.PI / 2 +
      Phaser.Math.Linear(-1.25, 1.25, index / (SPECK_COUNT - 1)) +
      Phaser.Math.FloatBetween(-0.15, 0.15),
    reach: Phaser.Math.FloatBetween(22, 36),
    size: Phaser.Math.FloatBetween(5, 7)
  }))

  const tint = addPokemonTintOverlay(scene, target, VIOLET_TINT)

  const [front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON] as const,
    duration: contact + AFTERMATH,
    delay,
    companions: [tint],
    onUpdate: (elapsed) => {
      const anchors = getPokemonAnchors(target, fallback)
      const bodyHeight = Math.max(24, anchors.y - anchors.top)
      const halfWidth = Phaser.Math.Clamp(bodyHeight * 0.45, 16, 30)
      const x = anchors.x
      const y = anchors.center

      // Closing rings: slate outside, lavender inside, both on the body.
      const closing = elapsed / contact
      if (closing < 1) {
        const rotation = ringRotation + closing * ringSpin
        const outer = Phaser.Math.Easing.Quadratic.In(closing)
        const outerAlpha =
          clamp01(closing / 0.12) * (1 - clamp01((closing - 0.7) / 0.3))
        drawZigzagRing(
          front,
          x,
          y,
          halfWidth *
            Phaser.Math.Linear(OUTER_START, RING_END_SCALE + 0.3, outer),
          rotation,
          SLATE,
          SLATE_DARK,
          outerAlpha
        )
        const innerProgress = clamp01(
          (closing - INNER_DELAY) / (1 - INNER_DELAY)
        )
        if (closing >= INNER_DELAY) {
          const inner = Phaser.Math.Easing.Quadratic.In(innerProgress)
          drawZigzagRing(
            front,
            x,
            y,
            halfWidth * Phaser.Math.Linear(INNER_START, RING_END_SCALE, inner),
            -rotation * 0.8,
            LAVENDER,
            LAVENDER_DEEP,
            clamp01(innerProgress / 0.15)
          )
        }
      }

      const sinceContact = elapsed - contact
      if (sinceContact < 0) return

      if (target) {
        const rise = clamp01(sinceContact / TINT_PEAK)
        const fall = clamp01((TINT_END - sinceContact) / (TINT_END - TINT_PEAK))
        syncPokemonTintOverlay(
          tint,
          target.sprite,
          TINT_ALPHA * Math.min(rise, fall)
        )
      }

      // Contact star: pop, brief hold, then shrink and fade.
      if (sinceContact < STAR_END) {
        const pop = Phaser.Math.Easing.Back.Out(
          clamp01(sinceContact / STAR_POP)
        )
        const fade = clamp01(
          (sinceContact - STAR_POP - STAR_HOLD) /
            (STAR_END - STAR_POP - STAR_HOLD)
        )
        drawSpikyStar(
          front,
          x,
          y,
          halfWidth * 1.2 * Phaser.Math.Linear(0.4, 1, pop) * (1 - fade * 0.45),
          starRotation + sinceContact * 0.002,
          1 - fade ** 1.5,
          1 - clamp01(sinceContact / (STAR_POP + STAR_HOLD))
        )
      }

      // Dark stars scatter up and out, then fade.
      for (const speck of specks) {
        const local = sinceContact - speck.start
        if (local < 0 || local >= speck.life) continue
        const life = local / speck.life
        const travel = Phaser.Math.Easing.Cubic.Out(life)
        const distance = halfWidth * 0.3 + travel * speck.reach
        const alpha = clamp01(local / 40) * (1 - clamp01((life - 0.55) / 0.45))
        drawSpeck(
          front,
          x + Math.cos(speck.angle) * distance,
          y + Math.sin(speck.angle) * distance - life * 8,
          speck.size * (1 - life * 0.3),
          alpha
        )
      }
    }
  })
}
