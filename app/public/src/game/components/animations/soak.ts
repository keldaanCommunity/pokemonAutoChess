import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  drawSmokeCloud,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getShadowWorldCenter,
  getSpriteVerticalAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage and PP are applied at the cast.
const DURATION = 1400
const DROP_COUNT = 24
const DROP_STAGGER = 18
const DROP_FALL = 240
const COLUMN_HALF_WIDTH = 42
const POUR_HEIGHT = 95
const SPLASH_LIFETIME = 280
const PUFF_COUNT = 5
const RIPPLE_STARTS = [170, 380]
const RIPPLE_LIFETIME = 520
const TINT_RISE = [260, 460]
const TINT_FADE = [860, 1160]
const TINT_ALPHA = 0.5
const DRIP_COUNT = 4
const ALLY_START = 350
const ALLY_STAGGER_PER_CELL = 45
const ALLY_DROPS = 3
const ALLY_DROP_STAGGER = 60
const ALLY_DROP_FALL = 210
const ALLY_RIPPLE_LIFETIME = 360

const WATER = 0x8fd6ff
const WATER_DEEP = 0x3f8fe0
const FOAM = 0xeef8ff
const SOAK_TINT = 0x2f6fe6

const clamp = (value: number) => Phaser.Math.Clamp(value, 0, 1)
const random = Phaser.Math.FloatBetween

/** Elongated falling drop: rounded head at (x, y) with a tapered streak above it. */
function drawDrop(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  length: number,
  width: number,
  alpha: number
) {
  graphics.fillStyle(WATER, 0.9 * alpha)
  graphics.fillTriangle(
    x,
    y - length,
    x - width / 2,
    y - width / 2,
    x + width / 2,
    y - width / 2
  )
  graphics.fillCircle(x, y - width / 2, width / 2)
  graphics.fillStyle(0xf2fcff, 0.9 * alpha)
  graphics.fillRect(x - width * 0.3, y - length * 0.65, 1, length * 0.45)
}

function drawRipple(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  progress: number,
  maxWidth: number
) {
  if (progress <= 0 || progress >= 1) return
  const width =
    maxWidth * (0.25 + 0.75 * Phaser.Math.Easing.Quadratic.Out(progress))
  const alpha = 1 - progress
  graphics.lineStyle(2, WATER_DEEP, 0.55 * alpha)
  graphics.strokeEllipse(x, y, width, width * GROUND_EFFECT_HEIGHT_RATIO)
  graphics.lineStyle(1, FOAM, 0.8 * alpha)
  graphics.strokeEllipse(
    x,
    y - 1,
    width * 0.92,
    width * 0.92 * GROUND_EFFECT_HEIGHT_RATIO
  )
}

export const soakAnimation: AbilityAnimation = ({
  scene,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  data
}) => {
  const findSprite = (x: number, y: number) =>
    pokemonsOnBoard.find(
      (pokemon) => pokemon.positionX === x && pokemon.positionY === y
    )
  // Ground point (visible shadow) and body top, following the sprite if it moves.
  const locate = (sprite: PokemonSprite | undefined, fallback: number[]) => {
    const ground =
      sprite?.active && sprite.shadow?.active
        ? getShadowWorldCenter(sprite.shadow)
        : { x: fallback[0], y: fallback[1] }
    const anchors = getSpriteVerticalAnchors(sprite?.sprite)
    return { x: ground.x, y: ground.y, top: anchors?.top ?? ground.y - 60 }
  }

  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const targetSprite = hasTarget ? findSprite(targetX, targetY) : undefined
  const overlay = hasTarget
    ? addPokemonTintOverlay(scene, targetSprite, SOAK_TINT)
    : undefined

  const drops = Array.from({ length: DROP_COUNT }, (_, index) => ({
    start: index * DROP_STAGGER + random(0, 20),
    offsetX: random(-COLUMN_HALF_WIDTH, COLUMN_HALF_WIDTH),
    landY: random(-6, 9),
    length: random(20, 34),
    width: random(4, 6),
    front: index % 3 !== 0,
    splash: [0, 1, 2].map(() => ({
      angle: random(-Math.PI * 0.85, -Math.PI * 0.15),
      speed: random(0.06, 0.12)
    }))
  }))
  const puffs = Array.from({ length: PUFF_COUNT }, (_, index) => ({
    start: 220 + index * 55 + random(0, 30),
    angle: (index / PUFF_COUNT) * Math.PI * 2 + random(-0.3, 0.3),
    size: random(11, 16),
    phase: random(0, Math.PI * 2)
  }))
  const drips = Array.from({ length: DRIP_COUNT }, (_, index) => ({
    start: 520 + index * 130 + random(0, 60),
    offsetX: random(-22, 22),
    height: random(0.35, 0.7)
  }))

  const allies = getImpactCells(data, "allies").map((cell) => {
    const fallback = transformEntityCoordinates(cell.x, cell.y, flip)
    const cells = hasTarget ? Math.hypot(cell.x - targetX, cell.y - targetY) : 0
    return {
      sprite: findSprite(cell.x, cell.y),
      fallback,
      start: ALLY_START + cells * ALLY_STAGGER_PER_CELL,
      drops: Array.from({ length: ALLY_DROPS }, () => ({
        offsetX: random(-16, 16),
        landY: random(-3, 5)
      }))
    }
  })

  const ground = scene.add.graphics().setDepth(DEPTH.ABILITY_GROUND_LEVEL)
  const back = scene.add.graphics().setDepth(DEPTH.HIT_FX_BELOW_POKEMON)
  const front = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(front)

  const drawTarget = (elapsed: number) => {
    const { x, y, top } = locate(targetSprite, targetCell)
    const sourceY = Math.min(top, y - 50) - POUR_HEIGHT

    for (const start of RIPPLE_STARTS) {
      drawRipple(ground, x, y + 2, (elapsed - start) / RIPPLE_LIFETIME, 104)
    }

    for (const drop of drops) {
      const t = (elapsed - drop.start) / DROP_FALL
      const dropX = x + drop.offsetX
      const landY = y + drop.landY
      if (t >= 0 && t < 1) {
        const dropY = Phaser.Math.Linear(
          sourceY,
          landY,
          Phaser.Math.Easing.Quadratic.In(t)
        )
        drawDrop(
          drop.front ? front : back,
          dropX,
          dropY,
          drop.length * (0.7 + t * 0.6),
          drop.width,
          clamp(t * 5)
        )
      }
      // Spray droplets thrown up where the drop lands.
      const s = (elapsed - drop.start - DROP_FALL) / SPLASH_LIFETIME
      if (s >= 0 && s < 1) {
        const age = s * SPLASH_LIFETIME
        for (const [index, bit] of drop.splash.entries()) {
          front.fillStyle(index === 0 ? FOAM : WATER, 0.9 * (1 - s))
          front.fillCircle(
            dropX + Math.cos(bit.angle) * bit.speed * age,
            landY + Math.sin(bit.angle) * bit.speed * age + 0.00035 * age * age,
            index === 0 ? 2 : 1.5
          )
        }
      }
    }

    for (const puff of puffs) {
      const p = (elapsed - puff.start) / 620
      if (p < 0 || p >= 1) continue
      const spread = 14 + 24 * Phaser.Math.Easing.Quadratic.Out(p)
      const alpha = clamp(p * 6) * (1 - p) ** 1.4
      drawSmokeCloud(
        front,
        x + Math.cos(puff.angle) * spread,
        y +
          Math.sin(puff.angle) * spread * GROUND_EFFECT_HEIGHT_RATIO -
          4 -
          p * 6,
        puff.size * (0.7 + p * 0.5),
        puff.size * (0.55 + p * 0.35),
        FOAM,
        0.85 * alpha,
        puff.phase + p * 2
      )
    }

    // Water running off the soaked target.
    for (const drip of drips) {
      const d = (elapsed - drip.start) / 300
      if (d < 0 || d >= 1) continue
      const startY = Phaser.Math.Linear(top, y, drip.height)
      drawDrop(
        front,
        x + drip.offsetX,
        Phaser.Math.Linear(startY, y, Phaser.Math.Easing.Quadratic.In(d)),
        8,
        3,
        clamp((1 - d) * 4)
      )
    }

    const tint =
      TINT_ALPHA *
      clamp((elapsed - TINT_RISE[0]) / (TINT_RISE[1] - TINT_RISE[0])) *
      (1 - clamp((elapsed - TINT_FADE[0]) / (TINT_FADE[1] - TINT_FADE[0])))
    syncPokemonTintOverlay(
      overlay,
      targetSprite?.sprite,
      tint * (targetSprite?.sprite.alpha ?? 1)
    )
  }

  const drawAllies = (elapsed: number) => {
    for (const ally of allies) {
      const local = elapsed - ally.start
      if (local < 0) continue
      const { x, y, top } = locate(ally.sprite, ally.fallback)
      const sourceY = Math.min(top, y - 40) - 30
      for (const [index, drop] of ally.drops.entries()) {
        const t = (local - index * ALLY_DROP_STAGGER) / ALLY_DROP_FALL
        if (t < 0 || t >= 1) continue
        drawDrop(
          front,
          x + drop.offsetX,
          Phaser.Math.Linear(
            sourceY,
            y + drop.landY,
            Phaser.Math.Easing.Quadratic.In(t)
          ),
          17,
          4.5,
          clamp(t * 5)
        )
      }
      const rippleStart = ALLY_DROP_FALL + ALLY_DROP_STAGGER
      drawRipple(
        ground,
        x,
        y + 2,
        (local - rippleStart) / ALLY_RIPPLE_LIFETIME,
        72
      )
    }
  }

  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!front.active) return
      const elapsed = counter.getValue() ?? 0
      ground.clear()
      back.clear()
      front.clear()
      if (hasTarget) drawTarget(elapsed)
      drawAllies(elapsed)
    },
    onComplete: () => front.destroy()
  })

  front.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    ground.destroy()
    back.destroy()
    overlay?.destroy()
  })
}
