import Phaser, { type GameObjects } from "phaser"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config/game/board"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawSmokeCloud,
  drawSnowflake,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  isBoardCell
} from "./helpers"

const CAST_DURATION = 1000
const GUST_TRAVEL_DURATION = AbilityConfigs[Ability.GLACIATE].impactDelay
const GUST_PARTICLE_TRAVEL_DURATION = 500
const IMPACT_DURATION = 500
const GUST_DURATION = GUST_TRAVEL_DURATION + IMPACT_DURATION
const GUST_FADE_DURATION = 180
const CAST_FADE_DURATION = 180
const WAVE_FADE_DURATION = 120
const CONTACT_BURST_DURATION = 260
const ICE = 0x9deaff
const PALE_ICE = 0xd9fbff
const BLUE = 0x51b9e8
const CRYSTAL_FRAMES = Array.from(
  { length: 15 },
  (_, index) => `GLACIATE/${index.toString().padStart(3, "0")}.png`
)
const WAVE_CRYSTAL_COUNT = 12
const WAVE_SNOWFLAKE_COUNT = 20
const CONTACT_CRYSTAL_COUNT = 6
const VORTEX_CRYSTAL_COUNT = 12
const ADJACENT_SPARK_COUNT = 4
const ADJACENT_SPARK_DURATION = 170
const ADJACENT_SPARK_INTERVAL =
  (IMPACT_DURATION - ADJACENT_SPARK_DURATION) / (ADJACENT_SPARK_COUNT - 1)
const ADJACENT_SPARK_DIRECTIONS = [-0.85, -0.25, 0.35, 0.9]
const { Clamp } = Phaser.Math

function getGlaciateCrystalFrames(scene: AbilityAnimationArgs["scene"]) {
  if (!scene.textures.exists("abilities")) return []
  const texture = scene.textures.get("abilities")
  return CRYSTAL_FRAMES.filter((frame) => texture.has(frame))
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

function drawContactBurst(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  time: number,
  alpha: number
) {
  const progress = Clamp(time / CONTACT_BURST_DURATION, 0, 1)
  const expansion = Phaser.Math.Easing.Quadratic.Out(progress)
  const fadeIn = Clamp(time / 24, 0, 1)
  const burstFade =
    1 -
    Phaser.Math.Easing.Sine.InOut(
      Clamp((time - 80) / (CONTACT_BURST_DURATION - 80), 0, 1)
    )
  const burstAlpha = alpha * fadeIn * burstFade
  const radius = 8 + expansion * 34

  for (let index = 0; index < 5; index++) {
    const angle = index * 2.399963229728653 + 0.35
    const puffX = x + Math.cos(angle) * radius
    const puffY =
      y + Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO - time * 0.012
    const size = 12 + (index % 3) * 3
    drawSmokeCloud(
      graphics,
      puffX,
      puffY,
      size,
      size * 0.68,
      index % 2 === 0 ? 0x83bfd2 : 0xb7dfe9,
      burstAlpha * 0.48,
      angle + time * 0.008
    )
  }

  for (let index = 0; index < 8; index++) {
    const angle = index * ((Math.PI * 2) / 8) + 0.18
    const flakeRadius = radius * (1.1 + (index % 3) * 0.08)
    drawSnowflake(
      graphics,
      x + Math.cos(angle) * flakeRadius + Math.sin(time * 0.012 + index) * 2,
      y +
        Math.sin(angle) * flakeRadius * GROUND_EFFECT_HEIGHT_RATIO -
        time * 0.012,
      2.6 + (index % 3) * 0.6,
      burstAlpha * 0.8,
      PALE_ICE
    )
  }
}

function drawAdjacentIceImpacts(
  graphics: GameObjects.Graphics,
  impactOffsets: { x: number; y: number }[],
  time: number
) {
  for (const [impactIndex, point] of impactOffsets.entries()) {
    const x = point.x
    const y = point.y - 18

    for (let spark = 0; spark < ADJACENT_SPARK_COUNT; spark++) {
      const sparkAge = time - spark * ADJACENT_SPARK_INTERVAL
      if (sparkAge < 0 || sparkAge > ADJACENT_SPARK_DURATION) continue

      const sparkAlpha =
        Clamp(sparkAge / 12, 0, 1) *
        Clamp((ADJACENT_SPARK_DURATION - sparkAge) / 60, 0, 1)
      const sparkProgress = Clamp(sparkAge / ADJACENT_SPARK_DURATION, 0, 1)
      const sparkTravel = Phaser.Math.Easing.Quadratic.Out(sparkProgress)
      const directionIndex =
        (spark * 3 + impactIndex) % ADJACENT_SPARK_DIRECTIONS.length
      const angle =
        -Math.PI / 2 +
        ADJACENT_SPARK_DIRECTIONS[directionIndex] +
        ((impactIndex % 3) - 1) * 0.08
      const travelDistance = 22 + ((spark + impactIndex) % 3) * 8
      const sparkX = x + Math.cos(angle) * travelDistance * sparkTravel
      const sparkY =
        y +
        Math.sin(angle) * travelDistance * sparkTravel -
        sparkTravel * (3 + ((spark + impactIndex) % 3) * 2)
      drawSnowflake(
        graphics,
        sparkX,
        sparkY,
        3.2 + ((spark + impactIndex) % 3) * 0.8,
        sparkAlpha * 0.86,
        PALE_ICE
      )
    }
  }
}

function updateVortexCrystals(
  crystals: GameObjects.Image[],
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  time: number,
  alpha: number
) {
  const progress = Clamp(time / 180, 0, 1)
  const expansion = 0.35 + 0.65 * Phaser.Math.Easing.Quadratic.Out(progress)
  const reveal = Clamp(time / 30, 0, 1)

  crystals.forEach((crystal, index) => {
    if (!crystal.active) return

    const orbitScale = index % 2 === 0 ? 1 : 0.64
    const direction = index % 4 < 2 ? 1 : -1
    const angle =
      (index / crystals.length) * Math.PI * 2 +
      time * direction * (index % 2 === 0 ? 0.007 : 0.009)
    crystal
      .setPosition(
        centerX + Math.cos(angle) * radiusX * orbitScale * expansion,
        centerY +
          Math.sin(angle) * radiusY * orbitScale * expansion -
          progress * (6 + (index % 3) * 2)
      )
      .setRotation(angle + time * (index % 2 === 0 ? 0.002 : -0.002))
      .setAlpha(alpha * reveal * (0.62 + (index % 3) * 0.08))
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
  drawContactBurst(graphics, centerX, centerY, time, alpha)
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
    const points = Array.from({ length: (steps + 1) * 2 }, (_, index) => {
      const reverse = index > steps
      const step = reverse ? steps * 2 - index : index
      const fraction = step / steps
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
      const side = reverse ? -1 : 1
      const offset = centerDrift + side * (layer.width * taper + edgeDrift)
      return new Phaser.Math.Vector2(
        start.x + directionX * along + normalX * offset,
        start.y + directionY * along + normalY * offset
      )
    })
    graphics.fillStyle(layer.color, fade * layer.alpha)
    graphics.fillPoints(points, true)
  }

  for (let index = 0; index < 3; index++) {
    const points = Array.from({ length: steps + 1 }, (_, step) => {
      const fraction = step / steps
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
        start.x + directionX * along + normalX * drift * taper,
        start.y + directionY * along + normalY * drift * taper
      )
    })
    graphics.lineStyle(1.1 + (index % 2) * 0.4, PALE_ICE, fade * 0.32)
    graphics.strokePoints(points, false)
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
      fade * 0.68,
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

function updateContactCrystals(
  crystals: GameObjects.Image[],
  x: number,
  y: number,
  time: number,
  alpha: number
) {
  const progress = Clamp(time / CONTACT_BURST_DURATION, 0, 1)
  const radius = 8 + 44 * Phaser.Math.Easing.Quadratic.Out(progress)
  const fadeIn = Clamp(time / 20, 0, 1)
  const burstFade =
    1 -
    Phaser.Math.Easing.Sine.InOut(
      Clamp((time - 80) / (CONTACT_BURST_DURATION - 80), 0, 1)
    )

  crystals.forEach((crystal, index) => {
    const angle = (index / crystals.length) * Math.PI * 2 + 0.18
    crystal
      .setPosition(
        x + Math.cos(angle) * radius,
        y + Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO - time * 0.012
      )
      .setRotation(angle + time * (index % 2 === 0 ? 0.002 : -0.002))
      .setAlpha(alpha * fadeIn * burstFade * (0.62 + (index % 3) * 0.08))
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
  const frames = getGlaciateCrystalFrames(scene)
  if (frames.length === 0) return

  const [x, y] = transformEntityCoordinates(targetX, targetY, flip)
  const animationDelay = Math.max(0, args.delay ?? 0)
  const centerY = y + 16
  const adjacentCells = getImpactCells(args.data)
    .filter((cell) => cell.x !== targetX || cell.y !== targetY)
    .map((cell) => {
      const [cellX, cellY] = transformEntityCoordinates(cell.x, cell.y, flip)
      return {
        x: cellX,
        y: cellY,
        offsetX: cellX - x,
        offsetY: cellY - y
      }
    })
  const offsets = [
    { x: 0, y: 0 },
    ...adjacentCells.map(({ offsetX, offsetY }) => ({
      x: offsetX,
      y: offsetY
    }))
  ]
  const minX = Math.min(0, ...offsets.map((point) => point.x))
  const maxX = Math.max(0, ...offsets.map((point) => point.x))
  const minY = Math.min(0, ...offsets.map((point) => point.y))
  const maxY = Math.max(0, ...offsets.map((point) => point.y))
  const vortexCenterX = x + (minX + maxX) / 2
  const vortexCenterY = y + (minY + maxY) / 2 - 18
  const vortexRadiusX = ((maxX - minX) / 2 + CELL_WIDTH * 0.65) * 0.82
  const vortexRadiusY = ((maxY - minY) / 2 + CELL_HEIGHT * 0.65) * 0.82
  const crystals = Array.from({ length: WAVE_CRYSTAL_COUNT }, (_, index) => {
    const crystal = scene.add
      .image(x, centerY, "abilities", frames[(index * 7) % frames.length])
      .setOrigin(0.5)
      .setDepth(DEPTH.PROJECTILE)
      .setScale(1.4 + (index % 3) * 0.18)
      .setAlpha(0)
    scene.abilitiesVfxGroup?.add(crystal)
    return crystal
  })
  const contactCrystals = Array.from(
    { length: CONTACT_CRYSTAL_COUNT },
    (_, index) => {
      const crystal = scene.add
        .image(x, centerY, "abilities", frames[(index * 5 + 2) % frames.length])
        .setOrigin(0.5)
        .setDepth(DEPTH.PROJECTILE)
        .setScale(0.58 + (index % 3) * 0.1)
        .setAlpha(0)
      scene.abilitiesVfxGroup?.add(crystal)
      return crystal
    }
  )
  const vortexCrystals = Array.from(
    { length: VORTEX_CRYSTAL_COUNT },
    (_, index) => {
      const crystal = scene.add
        .image(
          vortexCenterX,
          vortexCenterY,
          "abilities",
          frames[(index * 7 + 3) % frames.length]
        )
        .setOrigin(0.5)
        .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
        .setScale(0.72 + (index % 3) * 0.12)
        .setAlpha(0)
      scene.abilitiesVfxGroup?.add(crystal)
      return crystal
    }
  )
  const wave = scene.add.graphics().setDepth(DEPTH.HIT_FX_BELOW_POKEMON)
  scene.abilitiesVfxGroup?.add(wave)
  const vortex = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(vortex)

  let completed = false
  const tween = scene.tweens.addCounter({
    from: 0,
    to: IMPACT_DURATION,
    duration: IMPACT_DURATION,
    delay: animationDelay,
    onUpdate: (counter) => {
      if (!wave.active || !vortex.active) return
      const time = counter.getValue() ?? 0
      const expansion = Clamp(time / IMPACT_DURATION, 0, 1)
      const alpha =
        Clamp(time / 25, 0, 1) *
        Clamp((IMPACT_DURATION - time) / WAVE_FADE_DURATION, 0, 1)
      wave.clear()
      const shape = drawColdWave(wave, x, centerY, time, expansion, alpha)
      const { x: waveCenterX, y: waveCenterY, radiusX, radiusY } = shape
      vortex.clear()
      drawAdjacentIceImpacts(vortex, adjacentCells, time)
      updateContactCrystals(contactCrystals, x, centerY, time, alpha)
      updateVortexCrystals(
        vortexCrystals,
        vortexCenterX,
        vortexCenterY,
        vortexRadiusX,
        vortexRadiusY,
        time,
        alpha
      )
      crystals.forEach((crystal, index) => {
        const angle =
          (index / crystals.length) * Math.PI * 2 + Math.sin(index * 2.7) * 0.06
        const irregularity = 1 + Math.sin(angle * 5 - time * 0.01) * 0.05
        const crystalX =
          waveCenterX + Math.cos(angle) * radiusX * irregularity * 1.03
        const crystalY =
          waveCenterY +
          Math.sin(angle) * radiusY * irregularity * 1.03 +
          Math.sin(time * 0.012 + index) * 2
        crystal
          .setPosition(crystalX, crystalY)
          .setRotation(angle + time * (index % 2 === 0 ? 0.001 : -0.001))
          .setScale((1.4 + (index % 3) * 0.18) * (0.85 + expansion * 0.15))
          .setAlpha(alpha * (0.9 + (index % 3) * 0.03))
      })
    },
    onComplete: () => {
      completed = true
      wave.destroy()
      vortex.destroy()
      crystals.forEach((crystal) => crystal.destroy())
      contactCrystals.forEach((crystal) => crystal.destroy())
      vortexCrystals.forEach((crystal) => crystal.destroy())
    }
  })
  for (const effect of [wave, vortex]) {
    effect.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (!completed) tween.stop()
    })
  }
}
