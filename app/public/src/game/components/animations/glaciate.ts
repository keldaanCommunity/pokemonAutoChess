import Phaser, { type GameObjects } from "phaser"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config/game/board"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { angleBetween } from "../../../../../utils/number"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawSmokeCloud,
  drawSnowflake,
  GROUND_EFFECT_HEIGHT_RATIO,
  isBoardCell
} from "./helpers"

const CAST_DURATION = 1000
const GUST_TRAVEL_DURATION = AbilityConfigs[Ability.GLACIATE].impactDelay
const GUST_AFTER_ARRIVAL_DURATION = 500
const GUST_PARTICLE_TRAVEL_DURATION = 500
const CRYSTAL_FALL_DURATION = 300
const CRYSTAL_STAGGER = 14
const CRYSTAL_SHATTER_DURATION = 320
const IMPACT_DURATION =
  CRYSTAL_FALL_DURATION + 8 * CRYSTAL_STAGGER + CRYSTAL_SHATTER_DURATION
const GUST_DURATION = GUST_TRAVEL_DURATION + GUST_AFTER_ARRIVAL_DURATION
const GUST_FADE_DURATION = 180
const CAST_FADE_DURATION = 180
const WAVE_EXPANSION_DURATION = 420
const WAVE_FADE_DURATION = 160
const ICE = 0x9deaff
const PALE_ICE = 0xd9fbff
const BLUE = 0x51b9e8
const LANCE_TINT = 0xbce5ea
const LANCE_FRAMES = Array.from(
  { length: 6 },
  (_, index) => `GLACIAL_LANCE/${index.toString().padStart(3, "0")}.png`
)
const CRYSTAL_FRAMES = Array.from(
  { length: 15 },
  (_, index) => `GLACIATE/${index.toString().padStart(3, "0")}.png`
)
const GUST_ENDPOINT_FADE_STEPS = 5
const WAVE_CRYSTAL_COUNT = 8
const WAVE_SNOWFLAKE_COUNT = 20
const SHATTER_SHARD_COUNT = 7
const LANCE_FALL_HEIGHT = CELL_HEIGHT * 1.15
const LANCE_SIDE_ENTRY_DISTANCE = CELL_WIDTH * 0.8
const { Clamp } = Phaser.Math

function getGlaciateCrystalFrames(scene: AbilityAnimationArgs["scene"]) {
  if (!scene.textures.exists("abilities")) return []
  const texture = scene.textures.get("abilities")
  return CRYSTAL_FRAMES.filter((frame) => texture.has(frame))
}

function getGlacialLanceFrames(scene: AbilityAnimationArgs["scene"]) {
  if (!scene.textures.exists("abilities")) return []
  const texture = scene.textures.get("abilities")
  return LANCE_FRAMES.filter((frame) => texture.has(frame))
}

function fadeOut(time: number, endTime: number, duration: number) {
  const progress = Clamp((time - (endTime - duration)) / duration, 0, 1)
  return 1 - Phaser.Math.Easing.Sine.InOut(progress)
}

function getColdWaveShape(centerX: number, centerY: number, expansion: number) {
  const radiusX = CELL_WIDTH * 1.5 * expansion
  return {
    x: centerX,
    y: centerY,
    radiusX,
    radiusY: radiusX * GROUND_EFFECT_HEIGHT_RATIO
  }
}

function drawSnowClouds(
  graphics: GameObjects.Graphics,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  time: number,
  alpha: number
) {
  const reveal = Clamp(time / 60, 0, 1)
  const cloudAlpha = alpha * reveal * 0.34
  for (let index = 0; index < 8; index++) {
    const angle =
      index * 2.399963229728653 + Math.sin(index * 2.1) * 0.08 + time * 0.0004
    const puffSize = 17 + (index % 4) * 4
    const distance = radiusX + 10 + (index % 3) * 7
    const puffX =
      centerX + Math.cos(angle) * distance + Math.sin(time * 0.008 + index) * 2
    const puffY =
      centerY +
      Math.sin(angle) *
        (radiusY + (8 + (index % 3) * 4) * GROUND_EFFECT_HEIGHT_RATIO) -
      time * 0.004

    drawSmokeCloud(
      graphics,
      puffX,
      puffY,
      puffSize,
      puffSize * 0.68,
      index % 2 === 0 ? 0x83bfd2 : 0xb7dfe9,
      cloudAlpha,
      index * 1.3 + time * 0.009
    )
    drawSnowflake(
      graphics,
      puffX + Math.sin(time * 0.01 + index) * 3,
      puffY - puffSize * 0.12,
      1.8 + (index % 2) * 0.6,
      cloudAlpha * 0.95,
      PALE_ICE
    )
  }
}

function drawIceShard(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  alpha: number
) {
  const cosine = Math.cos(angle)
  const sine = Math.sin(angle)
  const points = [
    [0, -length],
    [width, -length * 0.12],
    [0, length * 0.7],
    [-width * 0.65, -length * 0.08]
  ].map(
    ([localX, localY]) =>
      new Phaser.Math.Vector2(
        x + localX * cosine - localY * sine,
        y + localX * sine + localY * cosine
      )
  )

  graphics.fillStyle(PALE_ICE, alpha * 0.9)
  graphics.fillPoints(points, true)
  graphics.lineStyle(1, ICE, alpha * 0.9)
  graphics.strokePoints(points, true)
}

function drawCrystalShatter(
  smoke: GameObjects.Graphics,
  fragments: GameObjects.Graphics,
  x: number,
  y: number,
  time: number,
  impactIndex: number
) {
  const progress = Clamp(time / CRYSTAL_SHATTER_DURATION, 0, 1)
  const spread = Phaser.Math.Easing.Quadratic.Out(progress)
  const alpha =
    Clamp(time / 18, 0, 1) *
    (1 -
      Phaser.Math.Easing.Sine.InOut(
        Clamp(time / CRYSTAL_SHATTER_DURATION, 0, 1)
      ))
  const radius = 20 + spread * 38

  for (let puff = 0; puff < 2; puff++) {
    const angle = impactIndex * 1.7 + puff * Math.PI
    const puffX = x + Math.cos(angle) * radius * 0.28
    const puffY = y + Math.sin(angle) * radius * 0.14 - spread * (8 + puff * 4)
    const size = 17 + puff * 3 + spread * 7
    drawSmokeCloud(
      smoke,
      puffX,
      puffY,
      size,
      size * 0.72,
      puff === 0 ? 0x83bfd2 : 0xb7dfe9,
      alpha * (0.68 - puff * 0.1),
      impactIndex + puff * 1.9 + time * 0.009
    )
  }

  drawSnowflake(
    fragments,
    x + Math.sin(time * 0.012 + impactIndex) * 4,
    y - 12 - spread * 25,
    4 + spread * 2,
    alpha,
    PALE_ICE
  )

  for (let index = 0; index < SHATTER_SHARD_COUNT; index++) {
    const angle = (index / SHATTER_SHARD_COUNT) * Math.PI * 2 + impactIndex
    const distance = radius * (0.45 + (index % 3) * 0.18)
    const shardX = x + Math.cos(angle) * distance * spread
    const shardY =
      y +
      Math.sin(angle) * distance * GROUND_EFFECT_HEIGHT_RATIO * spread -
      spread * (5 + (index % 2) * 3)
    drawIceShard(
      fragments,
      shardX,
      shardY,
      angle + time * (index % 2 === 0 ? 0.002 : -0.002),
      12 + (index % 3) * 4,
      4 + (index % 2) * 2,
      alpha * (0.88 + (index % 3) * 0.04)
    )
  }
}

function updateWaveCrystals(
  crystals: GameObjects.Image[],
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  time: number,
  alpha: number
) {
  const reveal = Clamp(time / 30, 0, 1)

  crystals.forEach((crystal, index) => {
    if (!crystal.active) return

    const angle =
      (index / crystals.length) * Math.PI * 2 +
      Math.sin(index * 2.7) * 0.06 +
      time * (index % 2 === 0 ? 0.0007 : -0.0008)
    crystal
      .setPosition(
        centerX + Math.cos(angle) * radiusX,
        centerY + Math.sin(angle) * radiusY
      )
      .setRotation(angle + time * (index % 2 === 0 ? 0.002 : -0.002))
      .setAlpha(alpha * reveal * (0.68 + (index % 3) * 0.07))
  })
}

function drawColdWave(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  time: number,
  expansion: number,
  alpha: number
) {
  const shape = getColdWaveShape(x, y, expansion)
  const { x: centerX, y: centerY, radiusX, radiusY } = shape
  const outer = Array.from({ length: 49 }, (_, index) => {
    const angle = (index / 48) * Math.PI * 2
    const irregularity =
      1 +
      Math.sin(angle * 5 - time * 0.012) * 0.07 +
      Math.sin(angle * 9 + time * 0.008) * 0.035
    return new Phaser.Math.Vector2(
      centerX + Math.cos(angle) * radiusX * irregularity,
      centerY + Math.sin(angle) * radiusY * irregularity
    )
  })
  graphics.fillStyle(BLUE, alpha * 0.22)
  graphics.fillPoints(outer, true)
  graphics.lineStyle(8, BLUE, alpha * 0.28)
  graphics.strokePoints(outer, false)
  graphics.lineStyle(2.5, ICE, alpha * 0.88)
  graphics.strokePoints(outer, false)

  drawSnowClouds(graphics, centerX, centerY, radiusX, radiusY, time, alpha)

  for (let index = 0; index < WAVE_SNOWFLAKE_COUNT; index++) {
    const angle =
      index * 2.399963229728653 + time * 0.0007 + Math.sin(index * 2.1) * 0.08
    const bandPosition = 0.62 + (index % 3) * 0.12
    const irregularity = 1 + Math.sin(angle * 5 - time * 0.01) * 0.05
    const flakeX =
      centerX + Math.cos(angle) * radiusX * bandPosition * irregularity
    const flakeY =
      centerY +
      Math.sin(angle) * radiusY * bandPosition * irregularity +
      Math.sin(time * 0.012 + index) * 2
    drawSnowflake(
      graphics,
      flakeX,
      flakeY,
      2.8 + (index % 4) * 0.7,
      alpha * (0.62 + (index % 4) * 0.11),
      PALE_ICE
    )
  }
  return shape
}

function drawCasterWind(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  time: number,
  front: boolean
) {
  const fade = fadeOut(time, CAST_DURATION, CAST_FADE_DURATION)
  const alpha = fade * Clamp(time / 60, 0, 1)
  const orbitScale = 0.7
  const tracks = [
    {
      radiusX: 140,
      radiusY: 37,
      offsetX: -22,
      offsetY: -29,
      tilt: -0.16,
      speed: 0.008,
      phase: -0.1,
      gap: 0.42,
      sweepX: 5,
      sweepY: 8,
      width: 3.2,
      color: BLUE,
      opacity: 0.78
    },
    {
      radiusX: 108,
      radiusY: 44,
      offsetX: 18,
      offsetY: -45,
      tilt: 0.18,
      speed: -0.0095,
      phase: 0.08,
      gap: 0.48,
      sweepX: 4,
      sweepY: 10,
      width: 2.8,
      color: ICE,
      opacity: 0.9
    },
    {
      radiusX: 88,
      radiusY: 23,
      offsetX: -4,
      offsetY: -23,
      tilt: 0.36,
      speed: 0.011,
      phase: -0.12,
      gap: 0.55,
      sweepX: 6,
      sweepY: 7,
      width: 2.4,
      color: PALE_ICE,
      opacity: 0.86
    }
  ]
  const segments = 32
  const orbitFlakePaths: Phaser.Math.Vector2[][] = []

  for (const track of tracks) {
    const orbitPhase = time * track.speed
    const startAngle =
      (front ? 0 : Math.PI) + track.gap + track.phase + orbitPhase
    const endAngle =
      (front ? Math.PI : Math.PI * 2) - track.gap + track.phase + orbitPhase
    const rotation = track.tilt
    const centers = Array.from({ length: segments + 1 }, (_, index) => {
      const angle = startAngle + (index / segments) * (endAngle - startAngle)
      const curvePhase = angle * 2 + track.phase
      const localX =
        Math.cos(angle) * track.radiusX + Math.sin(curvePhase) * track.sweepX
      const localY =
        Math.sin(angle) * track.radiusY + Math.sin(curvePhase) * track.sweepY
      return new Phaser.Math.Vector2(
        x +
          orbitScale *
            (track.offsetX +
              localX * Math.cos(rotation) -
              localY * Math.sin(rotation)),
        y +
          orbitScale *
            (track.offsetY +
              localX * Math.sin(rotation) +
              localY * Math.cos(rotation))
      )
    })
    const glow: Phaser.Math.Vector2[] = []
    const reverseGlow: Phaser.Math.Vector2[] = []
    const outer: Phaser.Math.Vector2[] = []
    const inner: Phaser.Math.Vector2[] = []
    const reverseOuter: Phaser.Math.Vector2[] = []
    const reverseInner: Phaser.Math.Vector2[] = []

    centers.forEach((point, index) => {
      const previous = centers[Math.max(0, index - 1)]
      const next = centers[Math.min(segments, index + 1)]
      const tangentX = next.x - previous.x
      const tangentY = next.y - previous.y
      const tangentLength = Math.hypot(tangentX, tangentY) || 1
      const normalX = -tangentY / tangentLength
      const normalY = tangentX / tangentLength
      const fraction = index / segments
      const taper = Math.pow(Math.sin(Math.PI * fraction), 0.72)
      const halfWidth = track.width * taper
      const glowHalfWidth = halfWidth * 2.5
      const innerHalfWidth = halfWidth * 0.34

      glow.push(
        new Phaser.Math.Vector2(
          point.x + normalX * glowHalfWidth,
          point.y + normalY * glowHalfWidth
        )
      )
      reverseGlow.push(
        new Phaser.Math.Vector2(
          point.x - normalX * glowHalfWidth,
          point.y - normalY * glowHalfWidth
        )
      )
      outer.push(
        new Phaser.Math.Vector2(
          point.x + normalX * halfWidth,
          point.y + normalY * halfWidth
        )
      )
      reverseOuter.push(
        new Phaser.Math.Vector2(
          point.x - normalX * halfWidth,
          point.y - normalY * halfWidth
        )
      )
      inner.push(
        new Phaser.Math.Vector2(
          point.x + normalX * innerHalfWidth,
          point.y + normalY * innerHalfWidth
        )
      )
      reverseInner.push(
        new Phaser.Math.Vector2(
          point.x - normalX * innerHalfWidth,
          point.y - normalY * innerHalfWidth
        )
      )
    })

    graphics.fillStyle(BLUE, alpha * (front ? 0.13 : 0.1))
    graphics.fillPoints([...glow, ...reverseGlow.reverse()], true)
    graphics.fillStyle(
      track.color,
      alpha * track.opacity * (front ? 0.35 : 0.28)
    )
    graphics.fillPoints([...outer, ...reverseOuter.reverse()], true)
    graphics.fillStyle(
      front ? PALE_ICE : ICE,
      alpha * track.opacity * (front ? 0.34 : 0.29)
    )
    graphics.fillPoints([...inner, ...reverseInner.reverse()], true)
    if (front) orbitFlakePaths.push(centers)
  }

  if (front) {
    const flakePositions = [0.2, 0.5, 0.8]
    orbitFlakePaths.forEach((path, pathIndex) => {
      flakePositions.forEach((progress, flakeIndex) => {
        const position = ((progress + pathIndex * 0.07) % 1) * (path.length - 1)
        const segment = Math.floor(position)
        const fraction = position - segment
        const from = path[segment]
        const to = path[Math.min(path.length - 1, segment + 1)]
        drawSnowflake(
          graphics,
          Phaser.Math.Linear(from.x, to.x, fraction),
          Phaser.Math.Linear(from.y, to.y, fraction),
          3.4 + (flakeIndex % 2) * 0.5,
          alpha * 0.84,
          PALE_ICE
        )
      })
    })

    for (let index = 0; index < 3; index++) {
      const angle = time * 0.0011 + index * ((Math.PI * 2) / 3)
      drawSnowflake(
        graphics,
        x + Math.cos(angle) * 24,
        y - 34 + Math.sin(angle) * 16,
        3.4 + (index % 2) * 0.6,
        alpha * 0.9,
        PALE_ICE
      )
    }
  }
}

function drawGust(
  graphics: GameObjects.Graphics,
  start: { x: number; y: number },
  end: { x: number; y: number },
  time: number
) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const distance = Math.hypot(dx, dy)
  if (distance < 1) return

  const progress = Clamp(time / GUST_TRAVEL_DURATION, 0, 1)
  const reach = distance * Phaser.Math.Easing.Quadratic.Out(progress)
  const fade =
    Clamp(time / 35, 0, 1) * fadeOut(time, GUST_DURATION, GUST_FADE_DURATION)
  const directionX = dx / distance
  const directionY = dy / distance
  const normalX = -directionY
  const normalY = directionX
  const steps = Math.max(2, Math.ceil(reach / 12))
  const endpointFadeSteps = Math.min(
    GUST_ENDPOINT_FADE_STEPS,
    Math.max(1, Math.floor(steps * 0.2))
  )
  const smoothstep = (value: number) => {
    const clamped = Clamp(value, 0, 1)
    return clamped * clamped * (3 - 2 * clamped)
  }
  const endpointOpacity = (fraction: number) =>
    Math.min(
      smoothstep((fraction * steps) / endpointFadeSteps),
      smoothstep(((1 - fraction) * steps) / endpointFadeSteps)
    )
  const arrivalProgress = Phaser.Math.Easing.Quadratic.Out(
    Clamp((progress - 0.72) / 0.28, 0, 1)
  )
  const layers = [
    { color: BLUE, width: 44, alpha: 0.18 },
    { color: ICE, width: 30, alpha: 0.2 },
    { color: PALE_ICE, width: 16, alpha: 0.17 }
  ]

  for (let layerIndex = 0; layerIndex < layers.length; layerIndex++) {
    const layer = layers[layerIndex]
    const getPoint = (fraction: number, side: number) => {
      const endOpacity = endpointOpacity(fraction)
      const along = reach * fraction
      const tipExpansion =
        1 + 0.22 * arrivalProgress * Clamp((fraction - 0.55) / 0.45, 0, 1)
      const tipSoftening =
        1 -
        0.16 *
          Phaser.Math.Easing.Sine.InOut(Clamp((fraction - 0.72) / 0.28, 0, 1))
      const taper =
        (0.62 + 0.38 * Math.sin(fraction * Math.PI)) *
        tipExpansion *
        tipSoftening
      const centerDrift =
        Math.sin(fraction * 4.5 * Math.PI - time * 0.009) * 2.5 +
        Math.sin(fraction * 2.5 * Math.PI + time * 0.006) * 1.5
      const edgeDrift =
        Math.sin(fraction * 8 * Math.PI - time * 0.012 + layerIndex) * 1.4
      const offset =
        centerDrift * endOpacity +
        side * (layer.width * taper * endOpacity + edgeDrift * endOpacity)
      return new Phaser.Math.Vector2(
        start.x + directionX * along + normalX * offset,
        start.y + directionY * along + normalY * offset
      )
    }
    const leftPoints = Array.from({ length: steps + 1 }, (_, step) =>
      getPoint(step / steps, 1)
    )
    const rightPoints = Array.from({ length: steps + 1 }, (_, step) =>
      getPoint(step / steps, -1)
    )
    const drawBand = (firstStep: number, lastStep: number, alpha: number) => {
      if (firstStep >= lastStep) return
      graphics.fillStyle(layer.color, fade * layer.alpha * alpha)
      graphics.fillPoints(
        [
          ...leftPoints.slice(firstStep, lastStep + 1),
          ...rightPoints.slice(firstStep, lastStep + 1).reverse()
        ],
        true
      )
    }

    for (let step = 0; step < endpointFadeSteps; step++) {
      drawBand(step, step + 1, smoothstep((step + 0.5) / endpointFadeSteps))
    }
    drawBand(endpointFadeSteps, steps - endpointFadeSteps, 1)
    for (let step = 0; step < endpointFadeSteps; step++) {
      const segment = steps - endpointFadeSteps + step
      drawBand(
        segment,
        segment + 1,
        smoothstep(1 - (step + 0.5) / endpointFadeSteps)
      )
    }
  }

  for (let index = 0; index < 3; index++) {
    const points = Array.from({ length: steps + 1 }, (_, step) => {
      const fraction = step / steps
      const endOpacity = endpointOpacity(fraction)
      const along = reach * fraction
      const tipExpansion =
        1 + 0.22 * arrivalProgress * Clamp((fraction - 0.55) / 0.45, 0, 1)
      const tipSoftening =
        1 -
        0.16 *
          Phaser.Math.Easing.Sine.InOut(Clamp((fraction - 0.72) / 0.28, 0, 1))
      const taper =
        (0.4 + Math.sin(fraction * Math.PI) * 0.6) * tipExpansion * tipSoftening
      const drift =
        Math.sin(fraction * 3 * Math.PI - time * 0.009 + index * 2.1) * 4 +
        Math.sin(fraction * 5 * Math.PI + time * 0.006 + index) * 1.5
      return new Phaser.Math.Vector2(
        start.x + directionX * along + normalX * drift * taper * endOpacity,
        start.y + directionY * along + normalY * drift * taper * endOpacity
      )
    })
    const width = 1.1 + (index % 2) * 0.4
    for (let step = 0; step < endpointFadeSteps; step++) {
      graphics.lineStyle(
        width,
        PALE_ICE,
        fade * 0.32 * smoothstep((step + 0.5) / endpointFadeSteps)
      )
      graphics.lineBetween(
        points[step].x,
        points[step].y,
        points[step + 1].x,
        points[step + 1].y
      )
    }
    const middlePoints = points.slice(
      endpointFadeSteps,
      steps - endpointFadeSteps + 1
    )
    if (middlePoints.length > 1) {
      graphics.lineStyle(width, PALE_ICE, fade * 0.32)
      graphics.strokePoints(middlePoints, false)
    }
    for (let step = 0; step < endpointFadeSteps; step++) {
      const segment = steps - endpointFadeSteps + step
      graphics.lineStyle(
        width,
        PALE_ICE,
        fade * 0.32 * smoothstep(1 - (step + 0.5) / endpointFadeSteps)
      )
      graphics.lineBetween(
        points[segment].x,
        points[segment].y,
        points[segment + 1].x,
        points[segment + 1].y
      )
    }
  }

  for (let index = 0; index < 20; index++) {
    const fraction =
      ((index + 0.5) / 20 + time / GUST_PARTICLE_TRAVEL_DURATION) % 1
    const drift =
      Math.sin(time * 0.014 + index * 2.4) * (8 + (index % 3) * 4) +
      Math.sin(index * 3.7) * 5
    drawSnowflake(
      graphics,
      start.x + directionX * reach * fraction + normalX * drift,
      start.y + directionY * reach * fraction + normalY * drift,
      2 + (index % 3) * 0.7,
      fade * 0.68 * endpointOpacity(fraction),
      PALE_ICE
    )
  }
}

function updateGustCrystals(
  crystals: GameObjects.Image[],
  start: { x: number; y: number },
  end: { x: number; y: number },
  time: number
) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const distance = Math.hypot(dx, dy)
  if (distance < 1) return

  const progress = Clamp(time / GUST_TRAVEL_DURATION, 0, 1)
  const reach = distance * Phaser.Math.Easing.Quadratic.Out(progress)
  const fade =
    Clamp(time / 35, 0, 1) * fadeOut(time, GUST_DURATION, GUST_FADE_DURATION)
  const directionX = dx / distance
  const directionY = dy / distance
  const normalX = -directionY
  const normalY = directionX

  crystals.forEach((crystal, index) => {
    if (!crystal.active) return
    const fraction =
      ((index + 0.5) / crystals.length + time / GUST_PARTICLE_TRAVEL_DURATION) %
      1
    const reveal = Clamp(time / 60, 0, 1)
    const edgeFade =
      Clamp(fraction / 0.12, 0, 1) * Clamp((1 - fraction) / 0.12, 0, 1)
    const envelope = Math.sin(fraction * Math.PI)
    const along = reach * fraction + Math.sin(time * 0.01 + index) * 5
    const drift =
      Math.sin(time * 0.014 + index * 2.7) * (8 + envelope * 38) +
      Math.sin(index * 3.1) * 5
    crystal
      .setPosition(
        start.x + directionX * along + normalX * drift,
        start.y + directionY * along + normalY * drift
      )
      .setRotation(time * 0.001 * (index % 2 === 0 ? 1 : -1) + index * 0.73)
      .setAlpha(fade * reveal * edgeFade * (0.62 + (index % 3) * 0.08))
  })
}

export const glaciateAnimation: AbilityAnimation = (args) => {
  const { scene, positionX, positionY, targetX, targetY, flip } = args
  if (!isBoardCell(positionX, positionY)) return

  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const targetCell = isBoardCell(targetX, targetY)
    ? transformEntityCoordinates(targetX, targetY, flip)
    : null
  const casterSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.positionX === positionX && pokemon.positionY === positionY
  )
  const targetSprite = isBoardCell(targetX, targetY)
    ? args.pokemonsOnBoard.find(
        (pokemon) =>
          pokemon.positionX === targetX && pokemon.positionY === targetY
      )
    : undefined
  const crystalFrames = getGlaciateCrystalFrames(scene)
  const gustCrystals =
    targetCell && crystalFrames.length > 0
      ? Array.from({ length: 12 }, (_, index) => {
          const crystal = scene.add
            .image(
              casterCell[0],
              casterCell[1],
              "abilities",
              crystalFrames[(index * 7) % crystalFrames.length]
            )
            .setOrigin(0.5)
            .setDepth(DEPTH.PROJECTILE)
            .setScale(0.68 + (index % 3) * 0.12)
            .setAlpha(0)
          scene.abilitiesVfxGroup?.add(crystal)
          return crystal
        })
      : []
  const back = scene.add.graphics().setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const front = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const gust = scene.add.graphics().setDepth(DEPTH.PROJECTILE)
  scene.abilitiesVfxGroup?.add(back)
  scene.abilitiesVfxGroup?.add(front)
  scene.abilitiesVfxGroup?.add(gust)

  let completed = false
  const tween = scene.tweens.addCounter({
    from: 0,
    to: CAST_DURATION,
    duration: CAST_DURATION,
    delay: Math.max(0, args.delay ?? 0),
    onUpdate: (counter) => {
      if (!back.active || !front.active || !gust.active) return
      const time = counter.getValue() ?? 0
      const casterPosition = casterSprite?.active
        ? casterSprite.getWorldTransformMatrix().transformPoint(0, -22)
        : { x: casterCell[0], y: casterCell[1] - 22 }
      const targetPosition = targetSprite?.active
        ? targetSprite.getWorldTransformMatrix().transformPoint(0, -18)
        : targetCell
          ? { x: targetCell[0], y: targetCell[1] - 18 }
          : null

      back.clear()
      front.clear()
      gust.clear()
      drawCasterWind(back, casterPosition.x, casterPosition.y, time, false)
      drawCasterWind(front, casterPosition.x, casterPosition.y, time, true)
      if (targetPosition && time <= GUST_DURATION) {
        drawGust(gust, casterPosition, targetPosition, time)
        updateGustCrystals(gustCrystals, casterPosition, targetPosition, time)
      }
    },
    onComplete: () => {
      completed = true
      back.destroy()
      front.destroy()
      gust.destroy()
      gustCrystals.forEach((crystal) => crystal.destroy())
    }
  })
  for (const effect of [back, front, gust]) {
    effect.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (!completed) tween.stop()
    })
  }
}

export const glaciateHitAnimation: AbilityAnimation = (args) => {
  const { scene, targetX, targetY, flip } = args
  if (!isBoardCell(targetX, targetY)) return
  const waveFrames = getGlaciateCrystalFrames(scene)
  const lanceFrames = getGlacialLanceFrames(scene)

  const [x, y] = transformEntityCoordinates(targetX, targetY, flip)
  const animationDelay = Math.max(0, args.delay ?? 0)
  const centerY = y + 16
  const impactCells = Array.from({ length: 9 }, (_, index) => ({
    x: targetX + (index % 3) - 1,
    y: targetY + Math.floor(index / 3) - 1,
    index
  }))
    .filter((cell) => isBoardCell(cell.x, cell.y))
    .map((cell) => {
      const [cellX, cellY] = transformEntityCoordinates(cell.x, cell.y, flip)
      const impactX = cellX
      const impactY = cellY + 16
      const radialX = impactX - x
      const radialY = impactY - centerY
      const radialLength = Math.hypot(radialX, radialY)
      const entryX =
        radialLength > 0
          ? (radialX / radialLength) * LANCE_SIDE_ENTRY_DISTANCE
          : 0
      const entryY =
        radialLength > 0
          ? (radialY / radialLength) * LANCE_SIDE_ENTRY_DISTANCE
          : 0
      const launchX = impactX + entryX
      const launchY = impactY + entryY - LANCE_FALL_HEIGHT

      return {
        x: impactX,
        y: impactY,
        launchX,
        launchY,
        rotation:
          angleBetween([launchX, launchY], [impactX, impactY]) - Math.PI / 2,
        index: cell.index
      }
    })
  const waveCrystals = waveFrames.length
    ? Array.from({ length: WAVE_CRYSTAL_COUNT }, (_, index) => {
        const crystal = scene.add
          .image(
            x,
            centerY,
            "abilities",
            waveFrames[(index * 2) % waveFrames.length]
          )
          .setOrigin(0.5)
          .setDepth(DEPTH.PROJECTILE)
          .setScale(1.25 + (index % 3) * 0.12)
          .setAlpha(0)
        scene.abilitiesVfxGroup?.add(crystal)
        return crystal
      })
    : []
  const fallingCrystals = lanceFrames.length
    ? impactCells.map((cell, index) => {
        const crystal = scene.add
          .image(cell.launchX, cell.launchY, "abilities", lanceFrames[0])
          .setOrigin(0.5)
          .setDepth(DEPTH.PROJECTILE)
          .setScale(1.65)
          .setTint(LANCE_TINT)
          .setAlpha(0)
        scene.abilitiesVfxGroup?.add(crystal)
        return { crystal, cell, index }
      })
    : []
  const wave = scene.add.graphics().setDepth(DEPTH.HIT_FX_BELOW_POKEMON)
  const smoke = scene.add.graphics().setDepth(DEPTH.HIT_FX_BELOW_POKEMON)
  const fragments = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(wave)
  scene.abilitiesVfxGroup?.add(smoke)
  scene.abilitiesVfxGroup?.add(fragments)

  const effects = [
    wave,
    smoke,
    fragments,
    ...waveCrystals,
    ...fallingCrystals.map(({ crystal }) => crystal)
  ]

  let completed = false
  const tween = scene.tweens.addCounter({
    from: 0,
    to: IMPACT_DURATION,
    duration: IMPACT_DURATION,
    delay: animationDelay,
    onUpdate: (counter) => {
      if (!wave.active || !smoke.active || !fragments.active) return
      const time = counter.getValue() ?? 0
      const expansion = Clamp(time / WAVE_EXPANSION_DURATION, 0, 1)
      const alpha =
        Clamp(time / 25, 0, 1) *
        Clamp((IMPACT_DURATION - time) / WAVE_FADE_DURATION, 0, 1)
      wave.clear()
      smoke.clear()
      fragments.clear()
      const shape = drawColdWave(wave, x, centerY, time, expansion, alpha)
      updateWaveCrystals(
        waveCrystals,
        shape.x,
        shape.y,
        shape.radiusX,
        shape.radiusY,
        time,
        alpha
      )

      for (const { crystal, cell, index } of fallingCrystals) {
        if (!crystal.active) continue
        const flightTime = time - index * CRYSTAL_STAGGER
        if (flightTime < 0) {
          crystal.setAlpha(0)
          continue
        }

        const progress = Clamp(flightTime / CRYSTAL_FALL_DURATION, 0, 1)
        const fall = Phaser.Math.Easing.Quadratic.In(progress)
        const frameIndex = Math.min(
          lanceFrames.length - 1,
          Math.floor(progress * lanceFrames.length)
        )
        crystal
          .setFrame(lanceFrames[frameIndex])
          .setPosition(
            Phaser.Math.Linear(cell.launchX, cell.x, fall),
            Phaser.Math.Linear(cell.launchY, cell.y, fall)
          )
          .setScale(1.55 + fall * 0.2)
          .setRotation(cell.rotation)
          .setAlpha(
            Clamp(flightTime / 30, 0, 1) *
              (flightTime < CRYSTAL_FALL_DURATION ? 1 : 0)
          )

        const impactTime = flightTime - CRYSTAL_FALL_DURATION
        if (impactTime >= 0 && impactTime <= CRYSTAL_SHATTER_DURATION) {
          drawCrystalShatter(
            smoke,
            fragments,
            cell.x,
            cell.y,
            impactTime,
            index
          )
        }
      }
    },
    onComplete: () => {
      completed = true
      effects.forEach((effect) => effect.destroy())
    }
  })

  effects.forEach((effect) => {
    effect.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (!completed) tween.stop()
    })
  })
}
