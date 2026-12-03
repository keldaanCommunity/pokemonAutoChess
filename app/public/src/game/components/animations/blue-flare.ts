import Phaser, { type GameObjects } from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Orientation, OrientationFlip } from "../../../../../types/enum/Game"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawSmokeCloud,
  getBoardBounds,
  getImpactCells,
  getShadowLocalCenter,
  isBoardCell
} from "./helpers"

const IMPACT_DELAY = AbilityConfigs[Ability.BLUE_FLARE].impactDelay
const STREAM_DURATION = 470
const BURST_DURATION = 620
const EXPLOSION_DURATION = 240
const { Clamp } = Phaser.Math
const FLAMES_PER_ORBIT = 8
const VORTEX_RADIUS_SCALE = 0.82
const VORTEX_TURNS = 0.6
const SMOKE_DURATION = 460
const SPARKS_PER_TARGET = 6
const SPARK_DURATION = 220
const SPARK_INTERVAL =
  (BURST_DURATION - SPARK_DURATION) / (SPARKS_PER_TARGET - 1)
const SPARK_DIRECTIONS = [-0.96, -0.68, -0.37, -0.12, 0.2, 0.54, 0.91]

// Approximate Reshiram's muzzle in its Charge frames, relative to each frame center.
const MUZZLE_OFFSETS: Record<Orientation, [number, number]> = {
  [Orientation.DOWN]: [0, -14],
  [Orientation.DOWNRIGHT]: [18, -15],
  [Orientation.RIGHT]: [23, -21],
  [Orientation.UPRIGHT]: [24, -23],
  [Orientation.UP]: [0, -30],
  [Orientation.UPLEFT]: [-24, -23],
  [Orientation.LEFT]: [-23, -21],
  [Orientation.DOWNLEFT]: [-18, -15]
}

function drawBlueFlame(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  rotation: number,
  alpha: number
) {
  const shape = [
    [0, -1.75],
    [0.18, -0.78],
    [0.72, -1.1],
    [0.55, -0.32],
    [0.78, 0.08],
    [0.42, 0.62],
    [-0.12, 0.56],
    [-0.65, 0.18],
    [-0.55, -0.4],
    [-0.28, -0.22]
  ]
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const points = (scale: number) =>
    shape.map(
      ([px, py]) =>
        new Phaser.Math.Vector2(
          x + (px * cos - py * sin) * size * scale,
          y + (px * sin + py * cos) * size * scale
        )
    )

  graphics.fillStyle(0x0750d8, alpha * 0.85)
  graphics.fillPoints(points(1), true)
  graphics.fillStyle(0x16bfff, alpha)
  graphics.fillPoints(points(0.68), true)
  graphics.fillStyle(0xc9ffff, alpha * 0.92)
  graphics.fillPoints(points(0.3), true)
}

function drawBlueFlareExplosion(graphics: GameObjects.Graphics, time: number) {
  if (time > EXPLOSION_DURATION) return

  const progress = Clamp(time / 95, 0, 1)
  const expansion = 0.45 + 0.55 * Phaser.Math.Easing.Quadratic.Out(progress)
  const fadeIn = Clamp(time / 12, 0, 1)
  const smokeFade = fadeIn * Clamp((EXPLOSION_DURATION - time) / 130, 0, 1)
  const burstFade = fadeIn * Clamp((190 - time) / 90, 0, 1)

  drawSmokeCloud(
    graphics,
    0,
    -18,
    CELL_WIDTH * 0.78 * expansion,
    CELL_HEIGHT * 0.62 * expansion,
    0x0750d8,
    smokeFade * 0.62,
    time * 0.018
  )

  const burstPoints = (scale: number) =>
    Array.from({ length: 24 }, (_, index) => {
      const isTip = index % 2 === 0
      const angle = -Math.PI / 2 + (index / 24) * Math.PI * 2
      const variation = isTip
        ? 0.82 + ((index * 7) % 5) * 0.045
        : 0.42 + ((index * 3) % 4) * 0.035
      return new Phaser.Math.Vector2(
        Math.cos(angle) * CELL_WIDTH * 0.62 * expansion * variation * scale,
        -18 +
          Math.sin(angle) * CELL_HEIGHT * 0.72 * expansion * variation * scale
      )
    })

  graphics.fillStyle(0x0750d8, burstFade * 0.86)
  graphics.fillPoints(burstPoints(1), true)
  graphics.fillStyle(0x16bfff, burstFade * 0.95)
  graphics.fillPoints(burstPoints(0.72), true)
  graphics.fillStyle(0xc9ffff, burstFade)
  graphics.fillPoints(burstPoints(0.4), true)
}

function addEffect(
  args: AbilityAnimationArgs,
  x: number,
  y: number,
  depth: number,
  duration: number,
  draw: (graphics: GameObjects.Graphics, time: number) => void,
  clipToBoard = false
) {
  const { scene, delay = 0 } = args
  const graphics = scene.add.graphics({ x, y }).setDepth(depth)
  scene.abilitiesVfxGroup?.add(graphics)
  let maskShape: GameObjects.Graphics | undefined
  if (clipToBoard) {
    const bounds = getBoardBounds(args.flip)
    maskShape = scene.add.graphics().setVisible(false)
    maskShape.fillStyle(0xffffff)
    maskShape.fillRect(bounds.x, bounds.y, bounds.width, bounds.height)
    const canvasMask =
      scene.renderer.type === Phaser.CANVAS
        ? maskShape.createGeometryMask()
        : null
    if (canvasMask) {
      graphics.setMask(canvasMask)
    } else {
      graphics.enableFilters()
      graphics.filters?.external.addMask(maskShape, false, scene.cameras.main)
    }
    scene.abilitiesVfxGroup?.add(maskShape)
  }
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
    onComplete: () => {
      graphics.destroy()
      maskShape?.destroy()
    }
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
  const visualOrientation = args.flip
    ? OrientationFlip[args.orientation]
    : args.orientation
  const muzzleOffset = MUZZLE_OFFSETS[visualOrientation]
  const casterSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.positionX === args.positionX &&
      pokemon.positionY === args.positionY
  )
  const casterImage = casterSprite?.sprite
  const muzzlePoint =
    casterImage?.active && casterImage.texture.key !== "loading_pokeball"
      ? casterImage
          .getWorldTransformMatrix()
          .transformPoint(muzzleOffset[0], muzzleOffset[1])
      : { x, y: y - 20 }
  const targetY = ty - 20
  const dx = tx - muzzlePoint.x
  const dy = targetY - muzzlePoint.y
  const distance = Math.hypot(dx, dy)
  if (!distance) return
  const angle = Math.atan2(dy, dx)

  addCasterHalo(args, x, y, STREAM_DURATION)
  addEffect(
    args,
    muzzlePoint.x,
    muzzlePoint.y,
    DEPTH.PROJECTILE,
    STREAM_DURATION,
    (g, time) => {
      const reach =
        distance *
        Phaser.Math.Easing.Quadratic.Out(Clamp(time / IMPACT_DELAY, 0, 1))
      const fade = Clamp((STREAM_DURATION - time) / 180, 0, 1)
      const rise = Clamp(time / 35, 0, 1)
      const alpha = rise * fade

      const ringStrokes: { points: Phaser.Math.Vector2[]; reveal: number }[] =
        []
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
        const beamCos = Math.cos(angle)
        const beamSin = Math.sin(angle)
        const ringPoints = Array.from({ length: 32 }, (_, index) => {
          const ellipseAngle = (index / 32) * Math.PI * 2
          const alongAxis = Math.cos(ellipseAngle) * radius * 0.45
          const acrossAxis = Math.sin(ellipseAngle) * radius
          return new Phaser.Math.Vector2(
            centerX + beamCos * alongAxis - beamSin * acrossAxis,
            centerY + beamSin * alongAxis + beamCos * acrossAxis
          )
        })
        ringStrokes.push({ points: ringPoints, reveal })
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

      for (const ring of ringStrokes) {
        g.lineStyle(7, 0x167aff, alpha * ring.reveal * 0.18)
        g.strokePoints(ring.points, true)
        g.lineStyle(2.5, 0x27dbff, alpha * ring.reveal * 0.85)
        g.strokePoints(ring.points, true)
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
    }
  )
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
  const impactPoints = [{ x: 0, y: 0 }, ...impactCells]
  const minX = Math.min(0, ...impactCells.map((cell) => cell.x))
  const maxX = Math.max(0, ...impactCells.map((cell) => cell.x))
  const minY = Math.min(0, ...impactCells.map((cell) => cell.y))
  const maxY = Math.max(0, ...impactCells.map((cell) => cell.y))
  const centerX = (minX + maxX) / 2
  const centerY = (minY + maxY) / 2
  const radiusX = ((maxX - minX) / 2 + CELL_WIDTH * 0.65) * VORTEX_RADIUS_SCALE
  const radiusY = ((maxY - minY) / 2 + CELL_HEIGHT * 0.65) * VORTEX_RADIUS_SCALE
  const orbits = [
    { centerX, centerY, radiusX, radiusY, speed: 1, phase: 0 },
    {
      centerX,
      centerY,
      radiusX: radiusX * 0.62,
      radiusY: radiusY * 0.62,
      speed: 0.88,
      phase: Math.PI / 10
    },
    {
      centerX: 0,
      centerY: 0,
      radiusX: CELL_WIDTH * 0.24 * VORTEX_RADIUS_SCALE,
      radiusY: CELL_HEIGHT * 0.24 * VORTEX_RADIUS_SCALE,
      speed: 0.76,
      phase: Math.PI / 5
    }
  ]

  addEffect(
    args,
    x,
    y,
    DEPTH.HIT_FX_ABOVE_POKEMON,
    BURST_DURATION,
    (g, time) => {
      const progress = Clamp(time / 180, 0, 1)
      const expansion = 0.35 + 0.65 * Phaser.Math.Easing.Quadratic.Out(progress)
      const alpha =
        Clamp(time / 40, 0, 1) * Clamp((BURST_DURATION - time) / 180, 0, 1)

      for (const [orbitIndex, orbit] of orbits.entries()) {
        for (let i = 0; i < FLAMES_PER_ORBIT; i++) {
          const index = orbitIndex * FLAMES_PER_ORBIT + i
          const speedVariation = (((i * 3 + orbitIndex) % 7) - 3) * 0.012
          const turns = VORTEX_TURNS * orbit.speed + speedVariation
          const angle =
            orbit.phase +
            (i / FLAMES_PER_ORBIT) * Math.PI * 2 +
            (time / BURST_DURATION) * Math.PI * 2 * turns
          const wobble = Math.sin(time / 75 + index * 1.9) * 3
          const orbitScale = 0.94 + Math.sin(time / 90 + index * 2.3) * 0.06
          const px =
            orbit.centerX +
            Math.cos(angle) * (orbit.radiusX * expansion * orbitScale + wobble)
          const py =
            orbit.centerY -
            12 -
            progress * (8 + (index % 4) * 2) +
            Math.sin(angle) * (orbit.radiusY * expansion * orbitScale + wobble)
          const size = (10 + (index % 4) * 1.6) * (orbitIndex === 2 ? 0.72 : 1)
          const flameTilt = Math.sin(angle) * 0.42 - 0.18
          const trail = size * 0.9

          g.lineStyle(1.5, 0x168cff, alpha * 0.3)
          g.lineBetween(
            px + Math.sin(angle) * trail,
            py - Math.cos(angle) * trail,
            px,
            py
          )
          drawBlueFlame(g, px, py, size, flameTilt, alpha)
        }
      }

      drawBlueFlareExplosion(g, time)

      const impactAlpha =
        Clamp(time / 12, 0, 1) * Clamp((125 - time) / 55, 0, 1)
      const impactProgress = Clamp(time / 50, 0, 1)
      for (const [impactIndex, point] of impactPoints.entries()) {
        const px = point.x
        const py = point.y - 18
        const isPrimaryTarget = impactIndex === 0
        const radius = 4 + impactProgress * 3

        if (!isPrimaryTarget) {
          g.fillStyle(0x1caeff, impactAlpha * 0.28)
          g.fillCircle(px, py, radius)
          g.lineStyle(1.25, 0x9eefff, impactAlpha * 0.9)
          g.strokeCircle(px, py, radius + 1)
          g.fillStyle(0xe5ffff, impactAlpha * 0.92)
          g.fillCircle(px, py, 1.5)
        }

        for (let spark = 0; spark < SPARKS_PER_TARGET; spark++) {
          const sparkAge = time - spark * SPARK_INTERVAL
          if (sparkAge < 0 || sparkAge > SPARK_DURATION) continue

          const sparkAlpha =
            Clamp(sparkAge / 12, 0, 1) *
            Clamp((SPARK_DURATION - sparkAge) / 65, 0, 1)
          const sparkProgress = Clamp(sparkAge / SPARK_DURATION, 0, 1)
          const sparkTravel = Phaser.Math.Easing.Quadratic.Out(sparkProgress)
          const directionIndex =
            (spark * 3 + impactIndex * 2) % SPARK_DIRECTIONS.length
          const angle =
            -Math.PI / 2 +
            SPARK_DIRECTIONS[directionIndex] +
            ((impactIndex % 3) - 1) * 0.08
          const startRadius = isPrimaryTarget ? 3 : radius * 0.35
          const travelDistance = 24 + ((spark * 7 + impactIndex * 3) % 4) * 8
          const wobble =
            Math.sin(time / 32 + spark * 1.8 + impactIndex) * 2 * sparkTravel
          const sparkX =
            px +
            Math.cos(angle) * (startRadius + travelDistance * sparkTravel) +
            wobble
          const sparkY =
            py +
            Math.sin(angle) * (startRadius + travelDistance * sparkTravel) -
            sparkTravel * (3 + ((spark + impactIndex) % 3) * 2)
          const size = 7 + ((spark * 2 + impactIndex) % 4) * 1.1
          const alpha = sparkAlpha * (0.72 + ((spark + impactIndex) % 3) * 0.09)

          drawBlueFlame(g, sparkX, sparkY, size, angle + Math.PI / 2, alpha)
        }
      }
      const smokeAlpha = Clamp((SMOKE_DURATION - time) / 150, 0, 1)
      const smokeRise = time * 0.035
      const smokeExpansion = 0.8 + 0.2 * Clamp(time / 120, 0, 1)
      g.fillStyle(0x173b6b, smokeAlpha * 0.4)
      g.fillEllipse(
        -38,
        -22 - smokeRise,
        60 * smokeExpansion,
        44 * smokeExpansion
      )
      g.fillStyle(0x356a9d, smokeAlpha * 0.34)
      g.fillEllipse(
        38,
        -28 - smokeRise,
        60 * smokeExpansion,
        44 * smokeExpansion
      )
      g.fillStyle(0x77b8cf, smokeAlpha * 0.26)
      g.fillEllipse(
        0,
        -40 - smokeRise,
        48 * smokeExpansion,
        36 * smokeExpansion
      )
      drawSmokeCloud(
        g,
        -38,
        -22 - smokeRise,
        30 * smokeExpansion,
        22 * smokeExpansion,
        0x173b6b,
        smokeAlpha * 0.42,
        time * 0.012
      )
      drawSmokeCloud(
        g,
        38,
        -28 - smokeRise,
        30 * smokeExpansion,
        22 * smokeExpansion,
        0x356a9d,
        smokeAlpha * 0.38,
        1.4 + time * 0.01
      )
      drawSmokeCloud(
        g,
        0,
        -40 - smokeRise,
        24 * smokeExpansion,
        18 * smokeExpansion,
        0x77b8cf,
        smokeAlpha * 0.3,
        2.8 + time * 0.009
      )
    },
    false
  )
}
