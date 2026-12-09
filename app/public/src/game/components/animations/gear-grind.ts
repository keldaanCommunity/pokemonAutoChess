import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawFourPointStar,
  drawSmokeCloud,
  getQuadraticBezierPoint,
  isBoardCell
} from "./helpers"

const FLIGHT = 320
// Matches the server's second damage tick (GearGrindStrategy, i * 250 ms).
const SECOND_LAUNCH = 250
const ARRIVALS = [FLIGHT, SECOND_LAUNCH + FLIGHT]
const GRIND = 400
const SEPARATE_START = ARRIVALS[1] + GRIND
const SEPARATE = 240
const SMOKE = 380
const DURATION = SEPARATE_START + SMOKE + 20

const GEAR_SCALE = 1.5
// Flattens the near-round sprite into a plate seen in perspective, so the tilt reads.
const GEAR_FLATTEN = 0.6
const GEAR_TILT = 0.42
const FLANK = 36
const BODY_OFFSET = 16
const SPARK_COUNT_PER_ARRIVAL = 11
const GRIND_SPARK_COUNT = 16
const GRIND_SPARK_INTERVAL = GRIND / GRIND_SPARK_COUNT
const { Clamp, Linear, FloatBetween } = Phaser.Math

type Spark = {
  start: number
  x: number
  y: number
  vx: number
  vy: number
  life: number
  length: number
}

type Puff = {
  dx: number
  dy: number
  radius: number
  delay: number
  phase: number
}

function createSparks(
  start: number,
  x: number,
  y: number,
  side: number,
  count: number,
  speed: number
): Spark[] {
  return Array.from({ length: count }, () => {
    // Mostly upward and away from the gear's own side.
    const angle = -Math.PI / 2 + side * FloatBetween(-0.25, 1.15)
    const velocity = FloatBetween(speed * 0.55, speed)
    return {
      start,
      x: x + FloatBetween(-3, 3),
      y: y + FloatBetween(-4, 4),
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity,
      life: FloatBetween(180, 300),
      length: FloatBetween(0.08, 0.13)
    }
  })
}

function drawSparks(
  graphics: GameObjects.Graphics,
  sparks: Spark[],
  time: number
) {
  graphics.clear()
  for (const spark of sparks) {
    const age = time - spark.start
    if (age < 0 || age > spark.life) continue
    const progress = age / spark.life
    const gravity = 0.00035 * age * age
    const x = spark.x + spark.vx * age
    const y = spark.y + spark.vy * age + gravity
    const tailX = x - spark.vx * spark.life * spark.length
    const tailY = y - (spark.vy + 0.0007 * age) * spark.life * spark.length
    const alpha = 1 - progress ** 2
    graphics.lineStyle(3.5, 0xff9d1c, 0.85 * alpha)
    graphics.lineBetween(tailX, tailY, x, y)
    graphics.lineStyle(1.6, 0xfff4a6, alpha)
    graphics.lineBetween(tailX, tailY, x, y)
  }
}

export const gearGrindAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  ap,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY) || !isBoardCell(targetX, targetY)) {
    return
  }

  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetCellX, targetCellY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
  const centerX = targetCellX
  const centerY = targetCellY - BODY_OFFSET
  // The first gear clamps the flank facing the caster, the second wraps around.
  const nearSide = casterX > centerX ? 1 : -1
  const sides = [nearSide, -nearSide]
  const size = GEAR_SCALE * Clamp(1 + (ap ?? 0) / 300, 1, 1.5)

  const effect = scene.add.container(0, 0).setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(effect)

  const smoke = scene.add.graphics()
  const star = scene.add.graphics().setPosition(centerX, centerY).setAlpha(0)
  drawFourPointStar(star, 0, 0, 30, 0xfff1a0, 0.75)
  drawFourPointStar(star, 0, 0, 18, 0xffffff, 1)
  star.fillStyle(0xffffff, 0.4).fillCircle(0, 0, 13)

  const hasAnimation = scene.anims.exists("GEAR_GRIND")
  const hasFrame =
    scene.textures.exists("abilities") &&
    scene.textures.get("abilities").has("GEAR_GRIND/000.png")

  const gears = sides.map((side, index) => {
    const launch = index * SECOND_LAUNCH
    const end = { x: centerX + side * FLANK, y: centerY + 4 }
    const start = { x: casterX, y: casterY - 20 }
    const control = {
      x: end.x + side * 70,
      y: Math.min(start.y, end.y) - 70
    }
    const sprite = hasFrame
      ? scene.add
          .sprite(start.x, start.y, "abilities", "GEAR_GRIND/000.png")
          .setVisible(false)
      : null
    if (sprite && hasAnimation) {
      sprite.play({ key: "GEAR_GRIND", startFrame: index })
    }
    return {
      sprite,
      side,
      launch,
      arrival: launch + FLIGHT,
      curve: { start, control, end },
      // Clockwise for the left gear so both inner edges dip into a V.
      tilt: -side * GEAR_TILT
    }
  })

  const sparkGraphics = scene.add.graphics()
  const sparks: Spark[] = gears.flatMap(({ side, arrival }) =>
    createSparks(
      arrival,
      centerX + side * 8,
      centerY + 2,
      side,
      SPARK_COUNT_PER_ARRIVAL,
      0.5
    )
  )
  for (let i = 0; i < GRIND_SPARK_COUNT; i++) {
    const side = i % 2 === 0 ? 1 : -1
    sparks.push(
      ...createSparks(
        ARRIVALS[1] + i * GRIND_SPARK_INTERVAL,
        centerX + side * 7,
        centerY + 2,
        side,
        1,
        0.38
      )
    )
  }

  const puffs: Puff[] = Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * Math.PI * 2 + FloatBetween(-0.3, 0.3)
    const reach = FloatBetween(20, 30)
    return {
      dx: Math.cos(angle) * reach,
      dy: Math.sin(angle) * reach * 0.55 + 6,
      radius: FloatBetween(8, 12),
      delay: FloatBetween(0, 70),
      phase: FloatBetween(0, Math.PI * 2)
    }
  })

  effect.add([
    smoke,
    ...gears.flatMap(({ sprite }) => (sprite ? [sprite] : [])),
    sparkGraphics,
    star
  ])

  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay,
    onUpdate: (counter) => {
      if (!effect.active) return
      const time = counter.getValue() ?? 0
      const separation = Clamp((time - SEPARATE_START) / SEPARATE, 0, 1)

      for (const { sprite, side, launch, arrival, curve, tilt } of gears) {
        if (!sprite) continue
        if (time < launch) {
          sprite.setVisible(false)
          continue
        }
        sprite.setVisible(true)
        if (time < arrival) {
          const t = (time - launch) / FLIGHT
          const eased = 1 - (1 - t) ** 2
          const point = getQuadraticBezierPoint(curve, eased)
          sprite
            .setPosition(point.x, point.y)
            .setScale(
              size * Linear(0.55, 1, t),
              size * Linear(0.55, 1, t) * Linear(1, GEAR_FLATTEN, eased)
            )
            .setRotation(Linear(-side * 1.2, tilt, eased))
            .setAlpha(Clamp(t * 4, 0, 1))
          continue
        }
        // Pressed against the flank: a short squeeze, then grinding jitter.
        const held = time - arrival
        const squeeze = Math.max(0, 1 - held / 90) * 5
        const grinding = time >= ARRIVALS[1] && separation === 0
        const jitterX = grinding ? Math.sin(time * 0.21 + side) * 1.6 : 0
        const jitterY = grinding ? Math.cos(time * 0.27 + side) * 1.2 : 0
        const away = separation ** 0.7
        sprite
          .setPosition(
            curve.end.x - side * squeeze + jitterX + side * away * 46,
            curve.end.y + jitterY - away * 22
          )
          .setScale(
            size * (1 - away * 0.15),
            size * (1 - away * 0.15) * GEAR_FLATTEN
          )
          .setRotation(tilt + side * away * 0.5)
          .setAlpha(1 - separation)
      }

      drawSparks(sparkGraphics, sparks, time)

      const flash = Clamp((time - SEPARATE_START) / 200, 0, 1)
      star
        .setAlpha(flash > 0 && flash < 1 ? (1 - flash) ** 1.5 : 0)
        .setScale(0.4 + flash * 0.9)
        .setRotation(flash * 0.35)

      smoke.clear()
      for (const puff of puffs) {
        const p = Clamp((time - SEPARATE_START - 40 - puff.delay) / SMOKE, 0, 1)
        if (p <= 0 || p >= 1) continue
        const grow = 1 - (1 - p) ** 2
        drawSmokeCloud(
          smoke,
          centerX + puff.dx * (0.5 + grow),
          centerY + puff.dy * (0.5 + grow) - grow * 6,
          puff.radius * (0.6 + grow * 0.6),
          puff.radius * (0.5 + grow * 0.45),
          0xe8dcb6,
          0.6 * (1 - p) ** 1.4,
          puff.phase + p * 2
        )
      }
    },
    onComplete: () => effect.destroy()
  })
  effect.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}
