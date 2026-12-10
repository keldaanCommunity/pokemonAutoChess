import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  getPokemonAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage is applied at the cast.
const DURATION = 1100
const CASTER_MIST_END = 700
const SPIRAL_DRAW = 200
const SPIRAL_END = 420
const WISP_START = 300
const WISP_FADE = [850, 1100]
const SHADOW_START = 300
const SHADOW_STAGGER = 35
const SHADOW_LIFETIME = 450
const SHADOW_COUNT = 10
const TINT_RISE = [300, 550]
const TINT_FADE = [850, 1100]

const MIST = 0x2a1038
const MIST_LIGHT = 0x5b286d
const MAGENTA = 0xff4fd8
const VIOLET = 0x8a2be2
const WISP_CORE = 0xffc4f4
const SHADOW = 0x24102f
const HEX_TINT = 0x2a1038

const random = Phaser.Math.FloatBetween

const WISP_SIDE = 22
const WISP_WIDTH = 7.5
const WISP_HEIGHT = 25
const SHADOW_REACH = 0.66
const TINT_ALPHA = 0.55

/** Inward-curling spiral, drawn up to `sweep` of its full length. */
function drawSpiral(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  rotation: number,
  sweep: number,
  alpha: number
) {
  const turns = Math.PI * 2.6
  const points: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= 28 * sweep; i++) {
    const t = i / 28
    const r = radius * (1 - t * 0.75)
    const angle = rotation + t * turns
    points.push(
      new Phaser.Math.Vector2(
        x + Math.cos(angle) * r,
        y + Math.sin(angle) * r * 0.85
      )
    )
  }
  if (points.length < 2) return
  graphics.lineStyle(5, VIOLET, 0.45 * alpha)
  graphics.strokePoints(points)
  graphics.lineStyle(2.5, MAGENTA, alpha)
  graphics.strokePoints(points)
}

/** Teardrop flame with its round base at (x, y) and a swaying tip above. */
function drawFlame(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  sway: number,
  color: number,
  alpha: number
) {
  if (width <= 0 || height <= 0) return
  const curve = new Phaser.Curves.Path(x - width, y)
  curve.quadraticBezierTo(
    x + sway,
    y - height,
    x - width * 0.9 + sway * 0.3,
    y - height * 0.5
  )
  curve.quadraticBezierTo(
    x + width,
    y,
    x + width * 0.9 + sway * 0.6,
    y - height * 0.45
  )
  const points = curve.getPoints(10)
  // Round base, from the right side under the flame back to the left.
  for (let i = 1; i < 8; i++) {
    const angle = (i / 8) * Math.PI
    points.push(
      new Phaser.Math.Vector2(
        x + Math.cos(angle) * width,
        y + Math.sin(angle) * width * 0.8
      )
    )
  }
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(points, true)
}

function drawWisp(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  sway: number,
  alpha: number
) {
  drawFlame(graphics, x, y, width, height, sway, VIOLET, 0.85 * alpha)
  drawFlame(
    graphics,
    x,
    y - 1,
    width * 0.65,
    height * 0.72,
    sway * 0.8,
    MAGENTA,
    alpha
  )
  graphics.fillStyle(WISP_CORE, alpha)
  graphics.fillCircle(x, y - 1, width * 0.32)
}

export const hexAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0
}) => {
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const targetSprite = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const overlay = hasTarget
    ? addPokemonTintOverlay(scene, targetSprite, HEX_TINT)
    : undefined

  const mist = Array.from({ length: 6 }, (_, index) => ({
    angle: (index / 6) * Math.PI * 2 + random(-0.3, 0.3),
    size: random(14, 18),
    phase: random(0, Math.PI * 2),
    front: index % 3 === 1
  }))
  const spiralRotations = [random(0, Math.PI * 2), random(0, Math.PI * 2)]
  const wispPhases = [random(0, Math.PI * 2), random(0, Math.PI * 2)]
  const shadows = Array.from({ length: SHADOW_COUNT }, (_, index) => ({
    start: SHADOW_START + index * SHADOW_STAGGER + random(0, 30),
    offsetX: ((index % 5) - 2) * 10 + random(-4, 4),
    size: random(9, 13),
    reach: random(0.75, 1),
    phase: random(0, Math.PI * 2),
    front: index % 2 === 0
  }))

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: DURATION,
    delay,
    companions: [overlay],
    onUpdate: (elapsed) => {
      drawCaster(elapsed)
      if (hasTarget) drawTarget(elapsed)
    }
  })

  const drawCaster = (elapsed: number) => {
    const strength =
      clamp01(elapsed / 100) * clamp01((CASTER_MIST_END - elapsed) / 200)
    if (strength <= 0) return
    const { x, center } = getPokemonAnchors(casterSprite, {
      x: casterCell[0],
      y: casterCell[1]
    })
    const swell = 0.85 + 0.25 * clamp01(elapsed / 400)
    for (const puff of mist) {
      const angle = puff.angle + elapsed * 0.0015
      const tremble = Math.sin(elapsed * 0.05 + puff.phase) * 1.5
      const px = x + Math.cos(angle) * 16 * swell + tremble
      const py = center + Math.sin(angle) * 13 * swell
      const shape = puff.phase + elapsed * 0.01
      if (puff.front) {
        drawSmokeCloud(
          front,
          px,
          py,
          puff.size * 0.8 * swell,
          puff.size * 0.65 * swell,
          MIST_LIGHT,
          0.45 * strength,
          shape
        )
        continue
      }
      // Violet glow around a dark core, behind the caster.
      drawSmokeCloud(
        back,
        px,
        py,
        puff.size * 1.35 * swell,
        puff.size * 1.1 * swell,
        VIOLET,
        0.4 * strength,
        shape
      )
      drawSmokeCloud(
        back,
        px,
        py,
        puff.size * swell,
        puff.size * 0.8 * swell,
        MIST,
        0.8 * strength,
        shape + 1
      )
    }
  }

  const drawTarget = (elapsed: number) => {
    const { x, y, top, center } = getPokemonAnchors(targetSprite, {
      x: targetCell[0],
      y: targetCell[1]
    })
    const height = Math.max(20, y - top)

    // Spirals curl in on both sides, then collapse into the wisps.
    for (const [index, sideSign] of [-1, 1].entries()) {
      const sx = x + sideSign * WISP_SIDE
      if (elapsed < SPIRAL_END) {
        const collapse = clamp01(
          (elapsed - WISP_START) / (SPIRAL_END - WISP_START)
        )
        drawSpiral(
          front,
          sx,
          center,
          14 * (1 - collapse * 0.8),
          spiralRotations[index] + elapsed * 0.012 * sideSign,
          clamp01(elapsed / SPIRAL_DRAW),
          1 - collapse
        )
      }

      const grow = clamp01((elapsed - WISP_START) / 140)
      if (grow <= 0) continue
      const fade = clamp01(
        (elapsed - WISP_FADE[0]) / (WISP_FADE[1] - WISP_FADE[0])
      )
      const flicker = 1 + Math.sin(elapsed * 0.03 + wispPhases[index]) * 0.12
      const rise = 8 * clamp01((elapsed - WISP_START) / 550) + fade * 10
      drawWisp(
        front,
        sx,
        center + 6 - rise,
        WISP_WIDTH * grow * (1 - fade * 0.7),
        WISP_HEIGHT * grow * flicker * (1 - fade * 0.6),
        Math.sin(elapsed * 0.018 + wispPhases[index]) * 3,
        1 - fade
      )
    }

    // Darkness climbing from the target's feet.
    for (const puff of shadows) {
      const p = (elapsed - puff.start) / SHADOW_LIFETIME
      if (p < 0 || p >= 1) continue
      const climb = Phaser.Math.Easing.Quadratic.Out(p)
      const alpha = clamp01(p * 5) * (1 - p) ** 1.2
      const layer = puff.front ? front : back
      const px = x + puff.offsetX + Math.sin(p * 6 + puff.phase) * 3
      const py = y - height * SHADOW_REACH * puff.reach * climb
      const radius = puff.size * (1 - p * 0.3)
      layer.lineStyle(2, SHADOW, 0.55 * alpha)
      layer.lineBetween(px, y, px + Math.sin(puff.phase) * 2, py)
      // Violet rim so the dark smoke still reads on dark ground.
      drawSmokeCloud(
        layer,
        px,
        py,
        radius * 1.3,
        puff.size * 1.15,
        MIST_LIGHT,
        0.65 * alpha,
        puff.phase + p * 3
      )
      drawSmokeCloud(
        layer,
        px,
        py,
        radius,
        puff.size * 0.9,
        SHADOW,
        (puff.front ? 0.6 : 0.8) * alpha,
        puff.phase + p * 3
      )
    }

    const tint =
      TINT_ALPHA *
      clamp01((elapsed - TINT_RISE[0]) / (TINT_RISE[1] - TINT_RISE[0])) *
      (1 - clamp01((elapsed - TINT_FADE[0]) / (TINT_FADE[1] - TINT_FADE[0])))
    syncPokemonTintOverlay(
      overlay,
      targetSprite?.sprite,
      tint * (targetSprite?.sprite.alpha ?? 1)
    )
  }
}
