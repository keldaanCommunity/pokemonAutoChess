import Phaser from "phaser"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addCasterHalo,
  getImpactCells,
  getShadowWorldCenter,
  isBoardCell
} from "./helpers"

const CHARGE_DURATION = 160
const TRAVEL_DURATION = 420
const IMPACT_DURATION = 220
const DURATION = CHARGE_DURATION + TRAVEL_DURATION + IMPACT_DURATION
const clamp = (value: number) => Phaser.Math.Clamp(value, 0, 1)

type Point = { x: number; y: number }
type ImpactPoint = Point & { getCenter: () => Point }

function drawArc(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  start: number,
  sweep: number,
  rotation: number,
  color: number,
  width: number,
  alpha: number
) {
  const points: Phaser.Math.Vector2[] = []
  for (let index = 0; index <= 10; index++) {
    const angle = start + (sweep * index) / 10
    const localX = Math.cos(angle) * radiusX
    const localY = Math.sin(angle) * radiusY
    points.push(
      new Phaser.Math.Vector2(
        x + localX * Math.cos(rotation) - localY * Math.sin(rotation),
        y + localX * Math.sin(rotation) + localY * Math.cos(rotation)
      )
    )
  }
  graphics.lineStyle(width, color, alpha)
  graphics.strokePoints(points, false)
}

function drawOrbArc(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  start: number,
  sweep: number,
  rotation: number,
  color: number,
  width: number,
  alpha: number,
  phase: number
) {
  const points: Phaser.Math.Vector2[] = []
  const segments = 12
  for (let index = 0; index <= segments; index++) {
    const angle = start + (sweep * index) / segments
    const ripple =
      Math.sin(angle * 3 + phase) * radiusX * 0.045 +
      Math.sin(angle * 5 - phase) * radiusY * 0.035
    const localX = Math.cos(angle) * (radiusX + ripple)
    const localY = Math.sin(angle) * (radiusY + ripple * 0.65)
    points.push(
      new Phaser.Math.Vector2(
        x + localX * Math.cos(rotation) - localY * Math.sin(rotation),
        y + localX * Math.sin(rotation) + localY * Math.cos(rotation)
      )
    )
  }

  for (let index = 0; index < segments; index++) {
    const envelope = Math.sin((Math.PI * (index + 0.5)) / segments)
    const variation = 0.82 + Math.sin(index * 2.1 + phase) * 0.18
    graphics.lineStyle(
      width * (0.28 + envelope * 0.72) * variation,
      color,
      alpha * (0.4 + envelope * 0.6)
    )
    graphics.lineBetween(
      points[index].x,
      points[index].y,
      points[index + 1].x,
      points[index + 1].y
    )
  }
}

function drawOrbSlash(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  angle: number,
  extent: number,
  color: number,
  width: number,
  alpha: number,
  phase: number
) {
  const points: Phaser.Math.Vector2[] = []
  const segments = 10
  const directionX = Math.cos(angle)
  const directionY = Math.sin(angle)
  const perpendicularX = -directionY
  const perpendicularY = directionX
  for (let index = 0; index <= segments; index++) {
    const progress = index / segments
    const along = (progress * 2 - 1) * extent
    const kink = Math.sin(index * 1.8 + phase) * radius * 0.075
    points.push(
      new Phaser.Math.Vector2(
        x + directionX * along * radius + perpendicularX * kink,
        y + directionY * along * radius + perpendicularY * kink
      )
    )
  }

  for (let index = 0; index < segments; index++) {
    const progress = (index + 0.5) / segments
    const taper = 0.2 + 0.8 * Math.sin(Math.PI * progress)
    graphics.lineStyle(width * taper, color, alpha * (0.45 + taper * 0.55))
    graphics.lineBetween(
      points[index].x,
      points[index].y,
      points[index + 1].x,
      points[index + 1].y
    )
  }
}

function drawOrb(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  elapsed: number,
  alpha: number
) {
  if (alpha <= 0) return
  const spin = elapsed * 0.006
  const orbit = elapsed * 0.013

  const colorFlows = [
    { color: 0xf12ee8, speed: 0.009, phase: 0.3, distance: 0.32 },
    { color: 0x21d8ff, speed: -0.013, phase: 2.1, distance: 0.36 },
    { color: 0x9b48ff, speed: 0.006, phase: 4.2, distance: 0.25 },
    { color: 0xffa53f, speed: -0.017, phase: 5.3, distance: 0.39 }
  ] as const
  for (const [index, flow] of colorFlows.entries()) {
    const angle = elapsed * flow.speed + flow.phase
    const flowX = x + Math.cos(angle) * radius * flow.distance
    const flowY = y + Math.sin(angle) * radius * flow.distance * 0.7
    graphics.fillStyle(flow.color, alpha * (index === 3 ? 0.34 : 0.5))
    graphics.fillEllipse(
      flowX,
      flowY,
      radius * (index % 2 === 0 ? 1.08 : 0.94),
      radius * (index % 2 === 0 ? 0.66 : 0.82)
    )
  }

  graphics.fillStyle(0x100b23, alpha * 0.58)
  graphics.fillEllipse(
    x + Math.cos(spin * 0.6) * radius * 0.08,
    y + Math.sin(spin * 0.8) * radius * 0.06,
    radius * 0.78,
    radius * 0.62
  )

  drawOrbSlash(
    graphics,
    x,
    y,
    radius,
    spin * 0.28 + 2.15,
    0.78,
    0x090613,
    radius * 0.32,
    alpha * 0.9,
    3.9
  )
  drawOrbSlash(
    graphics,
    x,
    y,
    radius,
    -spin * 0.36 + 0.62,
    0.54,
    0x1b1031,
    radius * 0.2,
    alpha * 0.78,
    1.2
  )

  drawOrbArc(
    graphics,
    x,
    y,
    radius * 1.02,
    radius * 0.76,
    orbit * 0.8 + 0.3,
    0.96,
    orbit * 0.32,
    0xff49e8,
    radius * 0.16,
    alpha * 0.98,
    0.7
  )
  drawOrbArc(
    graphics,
    x,
    y,
    radius * 0.94,
    radius * 0.68,
    -orbit * 1.05 + 2.75,
    0.82,
    -orbit * 0.42,
    0x38eaff,
    radius * 0.15,
    alpha,
    2.4
  )
  drawOrbArc(
    graphics,
    x,
    y,
    radius * 1.1,
    radius * 0.58,
    orbit * 1.28 + 4.75,
    0.72,
    orbit * 0.5,
    0xfff06b,
    radius * 0.11,
    alpha,
    4.8
  )
  drawOrbArc(
    graphics,
    x,
    y,
    radius * 0.64,
    radius * 0.48,
    -orbit * 0.92 + 1.1,
    0.9,
    -orbit * 0.24 - 0.3,
    0xc46bff,
    radius * 0.12,
    alpha * 0.9,
    1.6
  )
  drawOrbArc(
    graphics,
    x,
    y,
    radius * 1.16,
    radius * 0.52,
    orbit * 1.62 + 0.82,
    0.58,
    -orbit * 0.36,
    0xc9faff,
    radius * 0.085,
    alpha * 0.96,
    3.7
  )
  drawOrbArc(
    graphics,
    x,
    y,
    radius * 0.76,
    radius * 0.94,
    -orbit * 1.48 + 5.2,
    0.64,
    orbit * 0.62,
    0xff55dc,
    radius * 0.105,
    alpha * 0.94,
    5.8
  )

  drawOrbSlash(
    graphics,
    x,
    y,
    radius,
    spin * 0.45 + 0.55,
    1.14,
    0xf52cdd,
    radius * 0.13,
    alpha * 0.95,
    0.9
  )
  drawOrbSlash(
    graphics,
    x,
    y,
    radius,
    -spin * 0.62 + 2.55,
    1.08,
    0x38eaff,
    radius * 0.105,
    alpha * 0.92,
    2.7
  )
  drawOrbSlash(
    graphics,
    x,
    y,
    radius,
    spin * 0.88 + 1.5,
    0.62,
    0xfff078,
    radius * 0.075,
    alpha * 0.92,
    5.1
  )

  const fleckColors = [0x38eaff, 0xff49e8, 0xfff06b, 0xc46bff] as const
  for (let index = 0; index < 5; index++) {
    const angle = spin * (index % 2 === 0 ? -1 : 1) + index * 1.24
    const distance = radius * (0.22 + (index % 3) * 0.16)
    const fleckX = x + Math.cos(angle) * distance
    const fleckY = y + Math.sin(angle) * distance * 0.7
    graphics.fillStyle(fleckColors[index % fleckColors.length], alpha * 0.9)
    graphics.fillEllipse(fleckX, fleckY, 4.5, 2.8)
  }

  graphics.fillStyle(0xffffff, alpha * 0.95)
  graphics.fillCircle(x - radius * 0.28, y - radius * 0.3, radius * 0.08)
}

function drawTrail(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  directionX: number,
  directionY: number,
  radius: number,
  alpha: number
) {
  const colors = [0xff4ce6, 0x42eaff, 0xfff078, 0xa752ff, 0xffffff]
  const perpendicularX = -directionY
  const perpendicularY = directionX
  for (let index = 0; index < colors.length; index++) {
    const side = index - (colors.length - 1) / 2
    const length = radius * (0.8 + (index % 3) * 0.42)
    const centerX = x - directionX * radius * 0.55 + perpendicularX * side * 4
    const centerY = y - directionY * radius * 0.55 + perpendicularY * side * 4
    const tipX = centerX - directionX * length
    const tipY = centerY - directionY * length
    const halfWidth = 1.1 + (index % 2) * 0.8
    graphics.fillStyle(colors[index], alpha * (index === 4 ? 0.58 : 0.78))
    graphics.fillPoints(
      [
        new Phaser.Math.Vector2(
          centerX + perpendicularX * halfWidth,
          centerY + perpendicularY * halfWidth
        ),
        new Phaser.Math.Vector2(tipX, tipY),
        new Phaser.Math.Vector2(
          centerX - perpendicularX * halfWidth,
          centerY - perpendicularY * halfWidth
        )
      ],
      true
    )
  }
}

function drawImpact(
  graphics: Phaser.GameObjects.Graphics,
  point: Point,
  age: number
) {
  if (age < 0 || age > IMPACT_DURATION) return
  const expansion = clamp(age / 90)
  const alpha = 0.8 * clamp(age / 10) * (1 - clamp((age - 130) / 90))
  if (alpha <= 0) return
  const { x, y } = point
  const groundY = y
  const waveWidth = 36 + 54 * expansion
  const waveHeight = waveWidth * 0.5
  const rotation = age * 0.006

  graphics.fillStyle(0x9a27f2, alpha * 0.24)
  graphics.fillEllipse(x, groundY, waveWidth, waveHeight)
  graphics.fillStyle(0xf12ee8, alpha * 0.34)
  graphics.fillEllipse(x, groundY, waveWidth * 0.62, waveHeight * 0.56)

  drawArc(
    graphics,
    x,
    groundY,
    waveWidth * 0.5,
    waveHeight * 0.5,
    rotation,
    Math.PI * 1.62,
    0,
    0xff42e9,
    4.5 - expansion * 1.4,
    alpha * 0.96
  )
  drawArc(
    graphics,
    x,
    groundY,
    waveWidth * 0.38,
    waveHeight * 0.42,
    -rotation * 1.3 + 2.6,
    Math.PI * 0.82,
    0,
    0xf7ffff,
    2.6,
    alpha * 0.92
  )

  const flash = clamp((72 - age) / 58) * alpha
  graphics.fillStyle(0xf7ffff, flash)
  graphics.fillEllipse(x, groundY, 18 + expansion * 18, 9 + expansion * 9)

  const shardColors = [
    0xff4be9, 0xff4be9, 0xce54ff, 0x71f2ff, 0xff4be9, 0xffee73, 0xff4be9,
    0xce54ff, 0x71f2ff, 0xff4be9
  ] as const
  for (let index = 0; index < shardColors.length; index++) {
    const angle = (index / shardColors.length) * Math.PI * 2 + 0.16
    const inner = (8 + (index % 2) * 3) * expansion
    const outer = (25 + ((index * 3) % 4) * 6) * expansion
    const bladeWidth = (2.2 + (index % 3) * 0.9) * expansion
    const directionX = Math.cos(angle)
    const directionY = Math.sin(angle)
    const perpendicularX = -directionY
    const perpendicularY = directionX
    graphics.fillStyle(shardColors[index], alpha * 0.92)
    graphics.fillPoints(
      [
        new Phaser.Math.Vector2(
          x + directionX * inner + perpendicularX * bladeWidth,
          groundY + directionY * inner + perpendicularY * bladeWidth
        ),
        new Phaser.Math.Vector2(
          x + directionX * outer,
          groundY + directionY * outer
        ),
        new Phaser.Math.Vector2(
          x + directionX * inner - perpendicularX * bladeWidth,
          groundY + directionY * inner - perpendicularY * bladeWidth
        )
      ],
      true
    )
  }

  const lanceOffsets = [-34, -22, -11, 2, 14, 26, 36] as const
  const lanceHeights = [24, 39, 28, 46, 34, 43, 22] as const
  const lanceColors = [
    0xff4be9, 0x71f2ff, 0xffee73, 0xff4be9, 0xce54ff, 0x71f2ff, 0xffee73
  ] as const
  for (let index = 0; index < lanceOffsets.length; index++) {
    const baseX = x + lanceOffsets[index] * expansion
    const baseY = groundY + 4
    const tipX = baseX + Math.sin(age * 0.025 + index * 1.7) * 2.5
    const tipY = baseY - lanceHeights[index] * (0.3 + expansion * 0.7)
    const color = lanceColors[index]
    graphics.lineStyle(4, color, alpha * 0.28)
    graphics.lineBetween(baseX, baseY, tipX, tipY)
    graphics.lineStyle(index % 2 === 0 ? 1.8 : 1.3, color, alpha * 0.96)
    graphics.lineBetween(baseX, baseY, tipX, tipY)
  }

  const sparkColors = [0xffee73, 0xf7ffff, 0x71f2ff, 0xff4be9] as const
  for (let index = 0; index < 10; index++) {
    const angle = index * 2.37 + 0.4
    const distance = (15 + (index % 4) * 7) * expansion
    const sparkX = x + Math.cos(angle) * distance
    const sparkY = groundY + Math.sin(angle) * distance * 0.6
    const size = 2.4 + (index % 3)
    graphics.fillStyle(sparkColors[index % sparkColors.length], alpha * 0.94)
    graphics.fillRect(sparkX - size / 2, sparkY - size / 2, size, size)
  }
}

function getImpacts(args: AbilityAnimationArgs): ImpactPoint[] {
  const cells = Array.isArray(args.data?.targets)
    ? getImpactCells(args.data)
    : isBoardCell(args.targetX, args.targetY)
      ? [{ x: args.targetX, y: args.targetY }]
      : []

  return cells.map(({ x, y }) => {
    const [screenX, screenY] = transformEntityCoordinates(x, y, args.flip)
    const targetSprite = args.pokemonsOnBoard.find(
      (pokemon) =>
        pokemon.active && pokemon.positionX === x && pokemon.positionY === y
    )

    return {
      x: screenX,
      y: screenY - 20,
      getCenter: () => {
        const shadow = targetSprite?.shadow
        if (shadow?.active) return getShadowWorldCenter(shadow)
        if (targetSprite?.active) {
          return targetSprite.getWorldTransformMatrix().transformPoint(0, 5)
        }
        return { x: screenX, y: screenY + 5 }
      }
    }
  })
}

export const psystrikeAnimation: AbilityAnimation = (args) => {
  const { scene, positionX, positionY, targetX, targetY, flip, delay, ap } =
    args
  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const hasTarget = isBoardCell(targetX, targetY)
  const [targetScreenX, targetScreenY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [casterX, casterY]
  const directionLength =
    Math.hypot(targetScreenX - casterX, targetScreenY - casterY) || 1
  const directionX = (targetScreenX - casterX) / directionLength
  const directionY = (targetScreenY - casterY) / directionLength
  const start: Point = {
    x: casterX + directionX * 20,
    y: casterY - 24 + directionY * 12
  }
  const end: Point = hasTarget
    ? {
        x: targetScreenX - directionX * 10,
        y: targetScreenY - 20 - directionY * 10
      }
    : start
  const pathX = end.x - start.x
  const pathY = end.y - start.y
  const pathLengthSquared = pathX * pathX + pathY * pathY || 1
  const impacts = getImpacts(args).map((point) => ({
    ...point,
    progress: clamp(
      ((point.x - start.x) * pathX + (point.y - start.y) * pathY) /
        pathLengthSquared
    )
  }))
  const apScale = Phaser.Math.Clamp(1 + ap / 200, 1, 1.8)
  addCasterHalo(args, casterX, casterY, DURATION, {
    fill: 0x9b48ff,
    outline: 0xf12ee8,
    highlight: 0x21d8ff,
    inner: 0xfff06b
  })
  const front = scene.add.graphics().setDepth(DEPTH.PROJECTILE)
  const hitFx = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(front)
  scene.abilitiesVfxGroup?.add(hitFx)

  const draw = (elapsed: number) => {
    if (!front.active || !hitFx.active) return
    front.clear()
    hitFx.clear()

    const chargeProgress = clamp(elapsed / CHARGE_DURATION)
    const travelProgress = clamp((elapsed - CHARGE_DURATION) / TRAVEL_DURATION)
    const orbX = start.x + pathX * travelProgress
    const orbY = start.y + pathY * travelProgress
    const orbAlpha =
      1 - clamp((elapsed - CHARGE_DURATION - TRAVEL_DURATION + 24) / 24)
    const radius = (12 + 19 * chargeProgress) * apScale * 1.12

    if (travelProgress > 0 && travelProgress < 1) {
      drawTrail(
        front,
        orbX,
        orbY,
        directionX,
        directionY,
        radius,
        1 - travelProgress * 0.35
      )
    }
    drawOrb(front, orbX, orbY, radius, elapsed, orbAlpha)

    for (const impact of impacts) {
      const hitTime = CHARGE_DURATION + TRAVEL_DURATION * impact.progress
      const impactAge = elapsed - hitTime
      if (impactAge >= 0 && impactAge <= IMPACT_DURATION) {
        drawImpact(hitFx, impact.getCenter(), impactAge)
      }
    }
  }

  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, delay ?? 0),
    onUpdate: (counter) => draw(counter.getValue() ?? 0),
    onComplete: () => {
      front.destroy()
      hitFx.destroy()
    }
  })
  const stopTween = () => tween.stop()
  front.once(Phaser.GameObjects.Events.DESTROY, stopTween)
  hitFx.once(Phaser.GameObjects.Events.DESTROY, stopTween)
  draw(0)
}
