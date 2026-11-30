import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import { drawSmokeCloud, isBoardCell } from "./helpers"

export const ERUPTION_SHOT_INTERVAL = 100
export const ERUPTION_SHOT_DURATION = 600
const CAST_DURATION = 1800
const CAST_FADE_DURATION = 550
const FALL_DURATION = 240
const SCORIA_ARC_HEIGHT = 120
const COLUMN_BASE_OFFSET = 10
const { Clamp } = Phaser.Math

export function eruptionCastDuration(lastShotDelay: number) {
  return lastShotDelay + FALL_DURATION + CAST_FADE_DURATION
}

function drawScoria(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number,
  molten: boolean,
  shape = 0.5
) {
  graphics.fillStyle(molten ? 0xffc52c : 0xff7814, alpha)
  graphics.fillCircle(x, y, size)
  graphics.fillCircle(
    x - size * 0.6,
    y + size * (shape - 0.45),
    size * (0.38 + shape * 0.2)
  )
  graphics.fillCircle(
    x + size * 0.5,
    y - size * (0.26 + shape * 0.2),
    size * (0.5 - shape * 0.2)
  )
  graphics.fillStyle(molten ? 0xff7410 : 0x51231d, alpha)
  graphics.fillCircle(x - size * 0.15, y - size * 0.1, size * 0.72)
  graphics.fillStyle(molten ? 0xffef6a : 0xffb52a, alpha)
  graphics.fillCircle(x + size * 0.48, y + size * 0.25, size * 0.27)
  graphics.fillCircle(x - size * 0.45, y - size * 0.45, size * 0.12)
}

function drawColumn(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  time: number,
  color: number,
  alpha: number
) {
  const points: Phaser.Math.Vector2[] = []
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 12; i++) {
      const t = side === -1 ? i / 12 : 1 - i / 12
      const taper = 1 - t * 0.55
      const ripple =
        0.82 +
        Math.sin(t * 15 - time / 115 + side) * 0.1 +
        Math.sin(t * 27 - time / 175) * 0.08
      const sway = Math.sin(t * 8 - time / 170) * 0.15 * t
      points.push(
        new Phaser.Math.Vector2(
          x + width * (side * taper * ripple + sway),
          y - height * t
        )
      )
    }
    if (side === -1) {
      const drift = Math.sin(time / 160) * width * 0.12
      points.push(
        new Phaser.Math.Vector2(x - width * 0.32 + drift, y - height * 1.08),
        new Phaser.Math.Vector2(x - width * 0.2, y - height * 0.91),
        new Phaser.Math.Vector2(x + drift, y - height * 1.18),
        new Phaser.Math.Vector2(x + width * 0.2, y - height * 0.9),
        new Phaser.Math.Vector2(x + width * 0.35 + drift, y - height * 1.07)
      )
    }
  }
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(points, true)
}

function castEruption(args: Parameters<AbilityAnimation>[0]) {
  const { scene, positionX, positionY, flip, data, delay = 0 } = args
  if (!isBoardCell(positionX, positionY)) return
  const lastShotDelay: unknown = data?.lastShotDelay
  const duration =
    typeof lastShotDelay === "number" &&
    Number.isFinite(lastShotDelay) &&
    lastShotDelay >= 0 &&
    lastShotDelay <= 5900
      ? eruptionCastDuration(lastShotDelay)
      : CAST_DURATION
  const [x, y] = transformEntityCoordinates(positionX, positionY, flip)
  const column = scene.add.graphics().setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const smoke = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(column)

  const puffs = Array.from({ length: 9 }, (_, i) => ({
    side: i % 2 === 0 ? -1 : 1,
    distance: 12 + Math.random() * 18,
    height: Math.random() * 30,
    size: 10 + Math.random() * 10,
    phase: Math.random() * Math.PI * 2,
    start: Math.random() * 280,
    color: [0x422624, 0x7d3023, 0xd24928, 0xf17832][i % 4]
  }))
  const ejecta = Array.from({ length: 12 }, (_, i) => ({
    start: i * 95,
    dx: (Math.random() - 0.5) * 90,
    height: 85 + Math.random() * 85,
    size: 3 + Math.random() * 4,
    molten: i % 3 === 0
  }))
  const tween = scene.tweens.addCounter({
    from: 0,
    to: duration,
    duration,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!column.active || !smoke.active) return
      const time = counter.getValue() ?? 0
      const rise = Clamp(time / 210, 0, 1)
      const fade = Clamp((duration - time) / CAST_FADE_DURATION, 0, 1)
      column.clear()
      smoke.clear()
      drawColumn(
        column,
        x,
        y + COLUMN_BASE_OFFSET,
        36,
        155 * rise,
        time,
        0xba290b,
        fade
      )
      drawColumn(column, x, y + 9, 27, 145 * rise, time + 60, 0xff790e, fade)
      drawColumn(column, x, y + 8, 15, 127 * rise, time + 120, 0xffd439, fade)

      for (let i = 0; i < 7; i++) {
        const flow = ((time / 800 + i / 7) % 1) * rise
        const flowX = x + Math.sin(i * 2.4 + time / 240) * (8 + (i % 3))
        const flowAlpha = Math.sin(Math.PI * flow) * fade
        column.fillStyle(i % 2 === 0 ? 0xffef80 : 0xffa01b, flowAlpha * 0.8)
        column.fillEllipse(flowX, y + 5 - flow * 125, 3 + (i % 3), 10 + (i % 4))
      }

      for (const [i, chunk] of ejecta.entries()) {
        const age = time - chunk.start
        if (age < 0 || age > 650) continue
        const p = age / 650
        drawScoria(
          column,
          x + chunk.dx * p,
          y - chunk.height * p - 25 * Math.sin(Math.PI * p),
          chunk.size,
          fade * Clamp((1 - p) * 3, 0, 1),
          chunk.molten
        )
        if (i % 2 === 0) {
          column.fillStyle(0xffeb70, fade * (1 - p) * 0.8)
          column.fillCircle(x + chunk.dx * p * 0.5, y - chunk.height * p, 2)
        }
      }

      for (const puff of puffs) {
        const age = time - puff.start
        if (age < 0) continue
        const spread = Clamp(age / 850, 0, 1)
        const px = x + puff.side * (puff.distance + spread * 14)
        const radius = puff.size * (0.55 + spread * 0.65)
        const py = y + 24 - puff.height - spread * 8 - radius * 0.12
        drawSmokeCloud(
          smoke,
          px,
          py,
          radius,
          radius * 0.95,
          puff.color,
          fade * 0.86,
          puff.phase + time * 0.001
        )
      }
    },
    onComplete: () => column.destroy()
  })
  column.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    smoke.destroy()
  })
}

function fallingScoria(args: Parameters<AbilityAnimation>[0]) {
  const {
    scene,
    positionX,
    positionY,
    targetX,
    targetY,
    flip,
    delay = 0
  } = args
  if (!isBoardCell(positionX, positionY) || !isBoardCell(targetX, targetY))
    return
  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [x, y] = transformEntityCoordinates(targetX, targetY, flip)
  const startY = casterY + COLUMN_BASE_OFFSET
  const dx = x - casterX
  const dy = y - startY
  const flightX = (p: number) => Phaser.Math.Linear(casterX, x, p)
  const flightY = (p: number) =>
    Phaser.Math.Interpolation.QuadraticBezier(
      p,
      startY,
      (startY + y) / 2 - 2 * SCORIA_ARC_HEIGHT,
      y
    )
  const shape = Math.random()
  const molten = Math.random() < 0.25
  const effect = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(effect)
  const embers = Array.from({ length: 5 }, (_, i) => ({
    lag: 0.07 + i * 0.045,
    offset: (Math.random() - 0.5) * (5 + i * 2),
    size: 1.2 + Math.random() * 1.8,
    color: i % 2 === 0 ? 0xffc13b : 0xed5713
  }))
  const fragments = Array.from({ length: 6 }, (_, i) => ({
    dx: (i % 2 === 0 ? -1 : 1) * (8 + Math.random() * 14),
    lift: 8 + Math.random() * 18,
    size: 2 + Math.random() * 2,
    dark: i % 3 === 0
  }))
  const tween = scene.tweens.addCounter({
    from: 0,
    to: ERUPTION_SHOT_DURATION,
    duration: ERUPTION_SHOT_DURATION,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!effect.active) return
      const time = counter.getValue() ?? 0
      effect.clear()
      if (time < FALL_DURATION) {
        const p = time / FALL_DURATION
        const rockX = flightX(p)
        const rockY = flightY(p)
        for (const ember of embers) {
          const trail = p - ember.lag
          if (trail < 0) continue
          const velocityY = dy - 4 * SCORIA_ARC_HEIGHT * (1 - 2 * trail)
          const speed = Math.hypot(dx, velocityY) || 1
          const trailX = flightX(trail)
          const trailY = flightY(trail)
          effect.fillStyle(ember.color, 0.8)
          effect.fillCircle(
            trailX - (velocityY / speed) * ember.offset,
            trailY + (dx / speed) * ember.offset,
            ember.size
          )
        }
        drawScoria(effect, rockX, rockY, 11, 1, molten, shape)
        return
      }
      const age = time - FALL_DURATION
      const p = age / (ERUPTION_SHOT_DURATION - FALL_DURATION)
      const fade = 1 - p
      effect.fillStyle(0xffa51b, fade * 0.85)
      effect.fillEllipse(x, y + 6, 14 + p * 25, 6 + p * 8)
      effect.fillStyle(0xffe87b, Clamp(1 - age / 90, 0, 1))
      effect.fillEllipse(x, y + 3, 17 + p * 12, 11)
      for (const fragment of fragments) {
        const spread = 1 - (1 - p) ** 2
        const fx = x + fragment.dx * spread
        const fy = y + 4 - fragment.lift * 4 * p * (1 - p)
        const size = fragment.size * 1.15 * fade
        if (fragment.dark) {
          effect.fillStyle(0x5c261c, fade)
          effect.fillTriangle(
            fx - size,
            fy + size * 0.6,
            fx + size * 0.2,
            fy - size,
            fx + size,
            fy + size * 0.4
          )
        } else {
          effect.fillStyle(0xff8b1e, fade)
          effect.fillEllipse(fx, fy, size * 2, size * 2.8)
          effect.fillStyle(0xffd24b, fade * 0.9)
          effect.fillCircle(fx, fy, size * 0.4)
        }
      }
    },
    onComplete: () => effect.destroy()
  })
  effect.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}

export const eruptionAnimation: AbilityAnimation = (args) => {
  if (args.targetX === -1 && args.targetY === -1) {
    castEruption(args)
  } else {
    fallingScoria(args)
  }
}
