import Phaser, { type GameObjects } from "phaser"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawSmokeCloud,
  getImpactCells,
  getShadowLocalCenter,
  isBoardCell
} from "./helpers"

const IMPACT_DELAY = AbilityConfigs[Ability.BLUE_FLARE].impactDelay
const STREAM_DURATION = 470
const BURST_DURATION = 620
const { Clamp } = Phaser.Math

function drawImpactFlame(
  g: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  color: number,
  alpha: number,
  direction = -Math.PI / 2
) {
  const outline = [
    [-0.48, 0],
    [-0.63, -0.18],
    [-0.52, -0.38],
    [-0.63, -0.63],
    [-0.32, -0.48],
    [-0.38, -0.92],
    [-0.13, -0.73],
    [0.02, -1.18],
    [0.14, -0.72],
    [0.4, -0.94],
    [0.33, -0.49],
    [0.6, -0.64],
    [0.51, -0.31],
    [0.59, -0.16],
    [0.42, 0]
  ]
  const rotation = direction + Math.PI / 2
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  g.fillStyle(color, alpha)
  g.fillPoints(
    outline.map(([px, py]) => {
      const localX = px * width
      const localY = 8 + py * height
      return new Phaser.Math.Vector2(
        x + localX * cos - localY * sin,
        y + localX * sin + localY * cos
      )
    }),
    true
  )
}

function addEffect(
  args: AbilityAnimationArgs,
  x: number,
  y: number,
  depth: number,
  duration: number,
  draw: (graphics: GameObjects.Graphics, time: number) => void
) {
  const { scene, delay = 0 } = args
  const graphics = scene.add.graphics({ x, y }).setDepth(depth)
  scene.abilitiesVfxGroup?.add(graphics)
  const tween = scene.tweens.addCounter({
    from: 0,
    to: duration,
    duration,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!graphics.active) return
      graphics.clear()
      draw(graphics, counter.getValue() ?? 0)
    },
    onComplete: () => graphics.destroy()
  })
  graphics.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}

function addCasterHalo(
  args: AbilityAnimationArgs,
  x: number,
  y: number,
  duration: number
) {
  const { scene, positionX, positionY, pokemonsOnBoard, delay = 0 } = args
  const casterSprite = pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.positionX === positionX && pokemon.positionY === positionY
  )
  const halo = scene.add
    .graphics({ x, y: y + 5 })
    .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  if (casterSprite) {
    halo.setPosition(0, 5)
    casterSprite.addAt(halo, casterSprite.getIndex(casterSprite.sprite))
  }
  scene.abilitiesVfxGroup?.add(halo)

  const tween = scene.tweens.addCounter({
    from: 0,
    to: duration,
    duration,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!halo.active) return
      const time = counter.getValue() ?? 0
      const shadow = casterSprite?.shadow
      if (shadow) {
        const center = getShadowLocalCenter(shadow)
        halo.setPosition(center.x, center.y)
      }
      const fade = Clamp(time / 70, 0, 1) * Clamp((duration - time) / 130, 0, 1)
      halo.clear()
      halo.fillStyle(0x0878ff, fade * 0.36)
      halo.fillEllipse(0, 0, 82, 40)
      halo.lineStyle(3, 0x21cfff, fade * 0.95)
      halo.strokeEllipse(0, 0, 80, 38)
      halo.lineStyle(1.5, 0xbaffff, fade * 0.65)
      halo.strokeEllipse(0, 0, 58, 27)
    },
    onComplete: () => halo.destroy()
  })
  halo.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}

export const blueFlareAnimation: AbilityAnimation = (args) => {
  if (
    !isBoardCell(args.positionX, args.positionY) ||
    !isBoardCell(args.targetX, args.targetY)
  )
    return

  const [x, y] = transformEntityCoordinates(
    args.positionX,
    args.positionY,
    args.flip
  )
  const [tx, ty] = transformEntityCoordinates(
    args.targetX,
    args.targetY,
    args.flip
  )
  const dx = tx - x
  const dy = ty - y
  const distance = Math.hypot(dx, dy)
  if (!distance) return
  const angle = Math.atan2(dy, dx)

  addCasterHalo(args, x, y, STREAM_DURATION)
  addEffect(args, x, y - 20, DEPTH.PROJECTILE, STREAM_DURATION, (g, time) => {
    const reach =
      distance *
      Phaser.Math.Easing.Quadratic.Out(Clamp(time / IMPACT_DELAY, 0, 1))
    const fade = Clamp((STREAM_DURATION - time) / 180, 0, 1)
    const rise = Clamp(time / 35, 0, 1)
    const alpha = rise * fade

    for (const ring of [
      { position: 0.4, radius: 25 },
      { position: 0.75, radius: 27 }
    ]) {
      const along = distance * ring.position
      const reveal = Clamp((reach - along) / 45, 0, 1)
      if (reveal <= 0) continue
      const centerX = Math.cos(angle) * along
      const centerY = Math.sin(angle) * along
      const radius = ring.radius * (0.65 + 0.35 * reveal)
      g.lineStyle(7, 0x167aff, alpha * reveal * 0.18)
      g.strokeCircle(centerX, centerY, radius)
      g.lineStyle(2.5, 0x27dbff, alpha * reveal * 0.85)
      g.strokeCircle(centerX, centerY, radius)
    }

    g.fillStyle(0x1d7fff, alpha * 0.24)
    g.fillCircle(0, 0, 20)
    g.fillStyle(0xc9ffff, alpha * 0.8)
    g.fillCircle(0, 0, 8)

    if (reach <= 0) return
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const point = (along: number, across: number) =>
      new Phaser.Math.Vector2(
        cos * along - sin * across,
        sin * along + cos * across
      )
    const steps = Math.max(2, Math.ceil(reach / 8))
    for (const layer of [
      { width: 1, color: 0x1265ff, opacity: 0.75 },
      { width: 0.66, color: 0x00bfff, opacity: 0.9 },
      { width: 0.28, color: 0xb9ffff, opacity: 0.95 }
    ]) {
      const points: Phaser.Math.Vector2[] = []
      for (const side of [-1, 1]) {
        for (let i = 0; i <= steps; i++) {
          const fraction = side === -1 ? i / steps : 1 - i / steps
          const along = reach * fraction
          const flow = along - time * 0.65
          const ripple =
            Math.sin(flow * 0.095 + side) * 2 +
            Math.sin(flow * 0.21 - side * 2 + layer.width * 4) * 2 +
            Math.max(0, Math.sin(flow * 0.13 + side * 3)) * 5
          const edge =
            (12 + fraction * 8 + ripple) * Clamp((reach - along) / 18, 0, 1)
          const center = Math.sin(flow * 0.045) * 2
          points.push(point(along, center + side * edge * layer.width))
        }
      }
      g.fillStyle(layer.color, alpha * layer.opacity)
      g.fillPoints(points, true)
    }

    for (let i = 0; i < 5; i++) {
      const head = ((time * 0.8 + i * 47) % (distance + 50)) - 10
      const start = Math.max(0, head - 35 - (i % 2) * 12)
      const end = Math.min(reach, head)
      if (end <= start) continue
      const across = (i - 2) * 4 + Math.sin(time / 55 + i * 2) * 2
      const a = point(start, across)
      const b = point(end, across + Math.sin(i * 3) * 2)
      g.lineStyle(1.5 + (i % 2), 0x9effff, alpha * 0.65)
      g.lineBetween(a.x, a.y, b.x, b.y)
    }
  })
}

export const blueFlareHitAnimation: AbilityAnimation = (args) => {
  if (!isBoardCell(args.targetX, args.targetY)) return
  const [x, y] = transformEntityCoordinates(
    args.targetX,
    args.targetY,
    args.flip
  )
  const impactCells = getImpactCells(args.data)
    .filter((cell) => cell.x !== args.targetX || cell.y !== args.targetY)
    .map((cell) => {
      const [cellX, cellY] = transformEntityCoordinates(
        cell.x,
        cell.y,
        args.flip
      )
      return { x: cellX - x, y: cellY - y }
    })
  const impactDistance = Math.max(
    1,
    ...impactCells.map((cell) => Math.hypot(cell.x, cell.y))
  )
  const puffs = [
    { x: 0, y: -52, size: 30 },
    { x: 0, y: 52, size: 30 },
    { x: -62, y: 0, size: 28 },
    { x: 62, y: 0, size: 28 },
    { x: -47, y: -34, size: 32 },
    { x: 47, y: -34, size: 32 },
    { x: -47, y: 34, size: 32 },
    { x: 47, y: 34, size: 32 }
  ]

  addEffect(
    args,
    x,
    y,
    DEPTH.HIT_FX_ABOVE_POKEMON,
    BURST_DURATION,
    (g, time) => {
      const growth =
        0.35 + 0.65 * Phaser.Math.Easing.Quadratic.Out(Clamp(time / 170, 0, 1))
      const fade = Clamp((BURST_DURATION - time) / 320, 0, 1)
      const alpha = Clamp(time / 35, 0, 1) * fade
      const lift = time * 0.012
      for (const [index, puff] of puffs.entries()) {
        drawSmokeCloud(
          g,
          puff.x * growth,
          puff.y * growth - lift,
          puff.size * growth,
          puff.size * 0.78 * growth,
          index % 2 ? 0x0878ff : 0x0750d8,
          alpha * 0.57,
          index * 1.7 + time * 0.008
        )
      }

      for (const [index, puff] of puffs.slice(0, 4).entries()) {
        drawSmokeCloud(
          g,
          puff.x * growth * 0.65,
          puff.y * growth * 0.65 - lift,
          puff.size * growth * 0.68,
          puff.size * growth * 0.5,
          index % 2 ? 0x3fe6ff : 0x00b9ff,
          alpha * 0.6,
          index * 1.3 + time * 0.01
        )
      }

      const flash = Clamp((200 - time) / 150, 0, 1) * alpha
      drawSmokeCloud(
        g,
        0,
        -lift,
        31 * growth,
        26 * growth,
        0xbaffff,
        flash,
        time * 0.01
      )

      const flameAlpha = alpha * Clamp((430 - time) / 200, 0, 1)
      const burstGrowth = Phaser.Math.Easing.Quadratic.Out(
        Clamp(time / 130, 0, 1)
      )
      const burstAlpha = alpha * Clamp((360 - time) / 190, 0, 1)
      const spokeLengths = [62, 72, 82, 62, 62, 72, 82, 62]
      for (let index = 0; index < 8; index++) {
        const direction = -Math.PI / 2 + (index * Math.PI) / 4
        const length = spokeLengths[index] * burstGrowth
        const width = (16 + (index % 2) * 4) * burstGrowth
        drawImpactFlame(
          g,
          0,
          0,
          width,
          length,
          index % 2 ? 0x16cfff : 0x0873ff,
          burstAlpha * 0.62,
          direction
        )
      }
      for (const direction of [-Math.PI / 2, Math.PI / 2]) {
        drawImpactFlame(
          g,
          0,
          0,
          66 * growth,
          65 * growth,
          0x0873ff,
          flameAlpha * 0.9,
          direction
        )
        drawImpactFlame(
          g,
          0,
          0,
          48 * growth,
          49 * growth,
          0x16cfff,
          flameAlpha * 0.9,
          direction
        )
        drawImpactFlame(
          g,
          0,
          0,
          29 * growth,
          34 * growth,
          0xc3ffff,
          flameAlpha * 0.85,
          direction
        )
      }

      for (let i = 0; i < 20; i++) {
        const age = time - 70 - (i % 4) * 18
        if (age < 0) continue
        const angle = -Math.PI / 2 + (i / 20) * Math.PI * 2
        const distance = 16 + age * (0.18 + (i % 3) * 0.04)
        const px = Math.cos(angle) * distance
        const py = Math.sin(angle) * distance * 0.7
        const size = 3 + (i % 3)
        const emberAlpha = alpha * Clamp((470 - age) / 180, 0, 1)
        const tailX = Math.cos(angle) * size
        const tailY = Math.sin(angle) * size
        g.fillStyle(0x087aff, emberAlpha * 0.8)
        g.fillCircle(px - tailX * 0.6, py - tailY * 0.6, size * 0.7)
        g.fillCircle(px, py, size)
        g.fillStyle(0x38ddff, emberAlpha)
        g.fillCircle(px, py, size * 0.65)
        g.fillStyle(0xd9ffff, emberAlpha)
        g.fillCircle(px + tailX * 0.25, py + tailY * 0.25, size * 0.3)
      }

      for (const cell of impactCells) {
        const progress = Math.hypot(cell.x, cell.y) / impactDistance
        const arrival = 60 + progress * 100
        const flashAge = time - arrival
        const flashAlpha =
          Clamp(flashAge / 8, 0, 1) * Clamp((50 - flashAge) / 18, 0, 1)
        if (flashAlpha <= 0) continue
        g.fillStyle(0x21cfff, flashAlpha * 0.8)
        g.fillCircle(cell.x, cell.y - 18, 5)
        g.fillStyle(0xd9ffff, flashAlpha)
        g.fillCircle(cell.x, cell.y - 18, 2)
      }
    }
  )
}
