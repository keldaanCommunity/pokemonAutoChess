import Phaser, { type GameObjects } from "phaser"
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CELL_HEIGHT,
  CELL_WIDTH
} from "../../../../../config"
import {
  getAbilityAnimTimeScale,
  getAttackSpeed
} from "../../../../../config/game/ability-animation-speed"
import type {
  AbilityAnimation,
  AbilityAnimationArgs,
  AbilityAnimationMaker,
  AbilityAnimationOptions,
  HitSprite
} from "../../../../../types/Animation"
import type { Ability } from "../../../../../types/enum/Ability"
import type { Orientation } from "../../../../../types/enum/Game"
import { distanceE, distanceM } from "../../../../../utils/distance"
import { wait } from "../../../../../utils/function"
import { logger } from "../../../../../utils/logger"
import { angleBetween, max } from "../../../../../utils/number"
import { OrientationVector } from "../../../../../utils/orientation"
import { pickRandomIn } from "../../../../../utils/random"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type { DebugScene } from "../../scenes/debug-scene"
import type GameScene from "../../scenes/game-scene"
import { pixelHitArts } from "../auto-attack-projectiles/hit-arts"
import {
  ART_SCALE,
  playPixelEffect
} from "../auto-attack-projectiles/pixel-art"
import type PokemonSprite from "../pokemon-sprite"

/** Vertical-to-horizontal size for circular effects projected onto the ground. */
export const GROUND_EFFECT_HEIGHT_RATIO = 0.5

export function clamp01(value: number) {
  return Phaser.Math.Clamp(value, 0, 1)
}

const GLACIATE_CRYSTAL_FRAMES = Array.from(
  { length: 15 },
  (_, index) => `GLACIATE/${index.toString().padStart(3, "0")}.png`
)

export function getGlaciateCrystalFrames(scene: AbilityAnimationArgs["scene"]) {
  if (!scene.textures.exists("abilities")) return []
  const texture = scene.textures.get("abilities")
  return GLACIATE_CRYSTAL_FRAMES.filter((frame) => texture.has(frame))
}

export type AbilityCoordinates =
  [number, number, boolean?] | "target" | "caster"

/** True for integer coordinates inside the combat board. */
export function isBoardCell(x: unknown, y: unknown): x is number {
  return (
    typeof x === "number" &&
    typeof y === "number" &&
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    x < BOARD_WIDTH &&
    y >= 0 &&
    y < BOARD_HEIGHT
  )
}

/** Validates an unknown payload cell and narrows both coordinates. */
export function isBoardCellObject(
  value: unknown
): value is { x: number; y: number } {
  return (
    !!value &&
    typeof value === "object" &&
    "x" in value &&
    "y" in value &&
    typeof value.y === "number" &&
    isBoardCell(value.x, value.y)
  )
}

/**
 * Last board cell of the server's `effectInOrientation` line: one of 8
 * directions from the caster toward the target, up to the board edge. Used
 * when the payload has no `end` (sprite viewer presets).
 */
export function getOrientationLineEnd(
  casterX: number,
  casterY: number,
  targetX: number,
  targetY: number
) {
  const stepX = Math.sign(targetX - casterX)
  const stepY = Math.sign(targetY - casterY)
  let end = { x: targetX, y: targetY }
  if (stepX === 0 && stepY === 0) return end
  for (
    let x = casterX + stepX, y = casterY + stepY;
    isBoardCell(x, y);
    x += stepX, y += stepY
  ) {
    end = { x, y }
  }
  return end
}

/** Draws a pixel-stepped cloud; phase animates its shape, not its position. */
export function drawSmokeCloud(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  color: number,
  alpha: number,
  phase: number
) {
  const points: Phaser.Math.Vector2[] = []
  for (let index = 0; index <= 32; index++) {
    const angle = ((index % 32) / 32) * Math.PI * 2
    const irregularity =
      1 +
      Math.sin(angle * 3 + phase) * 0.08 +
      Math.sin(angle * 5 - phase * 0.7) * 0.1 +
      Math.cos(angle * 7 + phase * 0.4) * 0.04
    const px =
      x + (Math.round(Math.cos(angle) * irregularity * 12) / 12) * radiusX
    const py =
      y + (Math.round(Math.sin(angle) * irregularity * 9) / 9) * radiusY
    if (points.length > 0) {
      points.push(new Phaser.Math.Vector2(px, points[points.length - 1].y))
    }
    points.push(new Phaser.Math.Vector2(px, py))
  }
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(points, true)

  const shadow = Phaser.Display.Color.GetColor(
    Math.floor(((color >> 16) & 0xff) * 0.7),
    Math.floor(((color >> 8) & 0xff) * 0.7),
    Math.floor((color & 0xff) * 0.7)
  )
  graphics.fillStyle(shadow, alpha * 0.55)
  for (const [dx, dy] of [
    [-0.48, 0.22],
    [0.12, 0.35],
    [0.38, -0.18]
  ]) {
    const px = x + dx * radiusX
    const py = y + dy * radiusY
    graphics.fillRect(px, py, radiusX * 0.28, radiusY * 0.12)
    graphics.fillRect(
      px + radiusX * 0.08,
      py + radiusY * 0.12,
      radiusX * 0.3,
      radiusY * 0.1
    )
  }
  graphics.fillStyle(0xffffff, alpha * 0.12)
  graphics.fillRect(
    x - radiusX * 0.33,
    y - radiusY * 0.36,
    radiusX * 0.24,
    radiusY * 0.1
  )
}

/** Draws a tapered, undulating gust; timing inputs and time are in milliseconds. */
export function drawWavyGust(
  graphics: GameObjects.Graphics,
  start: { x: number; y: number },
  end: { x: number; y: number },
  time: number,
  travelDuration: number,
  duration: number,
  fadeDuration: number,
  bandColors: readonly [number, number, number],
  highlightColor: number,
  opacityScale = 1,
  includeHighlightLines = true,
  includeBands = true
) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const distance = Math.hypot(dx, dy)
  if (distance < 1) return null

  const progress = clamp01(time / travelDuration)
  const reach = distance * Phaser.Math.Easing.Quadratic.Out(progress)
  const fadeProgress = clamp01(
    (time - (duration - fadeDuration)) / fadeDuration
  )
  const fade =
    clamp01(time / 35) * (1 - Phaser.Math.Easing.Sine.InOut(fadeProgress))
  const directionX = dx / distance
  const directionY = dy / distance
  const normalX = -directionY
  const normalY = directionX
  const steps = Math.max(2, Math.ceil(reach / 12))
  const endpointFadeSteps = Math.min(5, Math.max(1, Math.floor(steps * 0.2)))
  const smoothstep = (value: number) => {
    const clamped = clamp01(value)
    return clamped * clamped * (3 - 2 * clamped)
  }
  const endpointOpacity = (fraction: number) =>
    Math.min(
      smoothstep((fraction * steps) / endpointFadeSteps),
      smoothstep(((1 - fraction) * steps) / endpointFadeSteps)
    )
  const arrivalProgress = Phaser.Math.Easing.Quadratic.Out(
    clamp01((progress - 0.72) / 0.28)
  )
  const layers = [
    { color: bandColors[0], width: 44, alpha: 0.18 },
    { color: bandColors[1], width: 30, alpha: 0.2 },
    { color: bandColors[2], width: 16, alpha: 0.17 }
  ]

  if (includeBands) {
    for (let layerIndex = 0; layerIndex < layers.length; layerIndex++) {
      const layer = layers[layerIndex]
      const getPoint = (fraction: number, side: number) => {
        const endOpacity = endpointOpacity(fraction)
        const along = reach * fraction
        const tipExpansion =
          1 + 0.22 * arrivalProgress * clamp01((fraction - 0.55) / 0.45)
        const tipSoftening =
          1 -
          0.16 *
            Phaser.Math.Easing.Sine.InOut(clamp01((fraction - 0.72) / 0.28))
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
        graphics.fillStyle(
          layer.color,
          fade * layer.alpha * alpha * opacityScale
        )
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
  }

  if (includeBands && includeHighlightLines) {
    for (let index = 0; index < 3; index++) {
      const points = Array.from({ length: steps + 1 }, (_, step) => {
        const fraction = step / steps
        const endOpacity = endpointOpacity(fraction)
        const along = reach * fraction
        const tipExpansion =
          1 + 0.22 * arrivalProgress * clamp01((fraction - 0.55) / 0.45)
        const tipSoftening =
          1 -
          0.16 *
            Phaser.Math.Easing.Sine.InOut(clamp01((fraction - 0.72) / 0.28))
        const taper =
          (0.4 + Math.sin(fraction * Math.PI) * 0.6) *
          tipExpansion *
          tipSoftening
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
          highlightColor,
          fade *
            0.32 *
            smoothstep((step + 0.5) / endpointFadeSteps) *
            opacityScale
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
        graphics.lineStyle(width, highlightColor, fade * 0.32 * opacityScale)
        graphics.strokePoints(middlePoints, false)
      }
      for (let step = 0; step < endpointFadeSteps; step++) {
        const segment = steps - endpointFadeSteps + step
        graphics.lineStyle(
          width,
          highlightColor,
          fade *
            0.32 *
            smoothstep(1 - (step + 0.5) / endpointFadeSteps) *
            opacityScale
        )
        graphics.lineBetween(
          points[segment].x,
          points[segment].y,
          points[segment + 1].x,
          points[segment + 1].y
        )
      }
    }
  }

  return { reach, directionX, directionY, fade, endpointOpacity }
}

/** Draws one half of GLACIATE's caster orbit around a world-space anchor. */
export function drawGlaciateCasterWind(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  time: number,
  front: boolean,
  duration: number,
  fadeDuration: number,
  orbitScale = 0.7
) {
  const fadeProgress = clamp01(
    (time - (duration - fadeDuration)) / fadeDuration
  )
  const fade = 1 - Phaser.Math.Easing.Sine.InOut(fadeProgress)
  const BLUE = 0x51b9e8
  const ICE = 0x9deaff
  const PALE_ICE = 0xd9fbff
  const alpha = fade * clamp01(time / 60)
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
        x + Math.cos(angle) * 24 * (orbitScale / 0.7),
        y + (-34 + Math.sin(angle) * 16) * (orbitScale / 0.7),
        3.4 + (index % 2) * 0.6,
        alpha * 0.9,
        PALE_ICE
      )
    }
  }
}

export function drawIceShard(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  alpha: number,
  paleIce: number,
  ice: number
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

  graphics.fillStyle(paleIce, alpha * 0.9)
  graphics.fillPoints(points, true)
  graphics.lineStyle(1, ice, alpha * 0.9)
  graphics.strokePoints(points, true)
}

/** Draws an eight-armed snowflake outline; callers provide its color and alpha. */
export function drawSnowflake(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number,
  color: number
) {
  graphics.lineStyle(1.5, color, alpha)
  graphics.lineBetween(x - size, y, x + size, y)
  graphics.lineBetween(x, y - size, x, y + size)
  graphics.lineBetween(
    x - size * 0.7,
    y - size * 0.7,
    x + size * 0.7,
    y + size * 0.7
  )
  graphics.lineBetween(
    x + size * 0.7,
    y - size * 0.7,
    x - size * 0.7,
    y + size * 0.7
  )
}

export function drawFourPointStar(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  color: number,
  alpha: number
) {
  if (alpha <= 0) return
  const point = (px: number, py: number) => new Phaser.Math.Vector2(px, py)
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(
    [
      point(x, y - size),
      point(x + size * 0.3, y - size * 0.3),
      point(x + size, y),
      point(x + size * 0.3, y + size * 0.3),
      point(x, y + size),
      point(x - size * 0.3, y + size * 0.3),
      point(x - size, y),
      point(x - size * 0.3, y - size * 0.3)
    ],
    true
  )
}

/**
 * Draws a heart centered at (x, y) with a 1 px outline and a white glint.
 * `size` is about the heart's half width.
 */
export function drawHeart(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number,
  color: number,
  outline: number
) {
  if (alpha <= 0) return
  const lobe = size * 0.3
  const fill = (fillColor: number, grow: number) => {
    graphics.fillStyle(fillColor, alpha)
    graphics.fillCircle(x - lobe, y - lobe * 0.4, lobe + grow)
    graphics.fillCircle(x + lobe, y - lobe * 0.4, lobe + grow)
    graphics.fillTriangle(
      x - size * 0.6 - grow,
      y - grow * 0.2,
      x + size * 0.6 + grow,
      y - grow * 0.2,
      x,
      y + size * 0.62 + grow * 1.4
    )
  }
  fill(outline, 1)
  fill(color, 0)
  graphics.fillStyle(0xffffff, 0.85 * alpha)
  graphics.fillRect(x - lobe - 1, y - lobe, 2, 2)
}

/** Draws a translucent water bubble centered at the given position. */
export function drawWaterBubble(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  alpha: number
) {
  graphics.fillStyle(0x68dff3, 0.23 * alpha)
  graphics.fillCircle(x, y, radius)
  graphics.lineStyle(1.2, 0xbaf8ff, 0.78 * alpha)
  graphics.strokeCircle(x, y, radius)
  graphics.fillStyle(0xf0ffff, 0.85 * alpha)
  graphics.fillCircle(x - radius * 0.28, y - radius * 0.3, radius * 0.22)
}

/** Interpolates packed RGB colors, rounding each channel to the nearest integer. */
export function interpolateColor(from: number, to: number, t: number) {
  const a = Phaser.Display.Color.IntegerToColor(from)
  const b = Phaser.Display.Color.IntegerToColor(to)
  return Phaser.Display.Color.GetColor(
    Math.round(Phaser.Math.Linear(a.red, b.red, t)),
    Math.round(Phaser.Math.Linear(a.green, b.green, t)),
    Math.round(Phaser.Math.Linear(a.blue, b.blue, t))
  )
}

/**
 * Level in [0, 1] of a brief flash, `age` ms after it starts: rises until `peak`,
 * stays full until `hold`, then falls back to 0 at `end`. It is 0 at any other age.
 */
export function getFlashLevel(
  age: number,
  peak: number,
  end: number,
  hold = peak
) {
  return clamp01(age / peak) * (1 - clamp01((age - hold) / (end - hold)))
}

export type QuadraticCurve = {
  start: { x: number; y: number }
  control: { x: number; y: number }
  end: { x: number; y: number }
}

/** Evaluates a quadratic Bézier curve at progress t. */
export function getQuadraticBezierPoint(curve: QuadraticCurve, t: number) {
  const inverse = 1 - t
  return {
    x:
      inverse ** 2 * curve.start.x +
      2 * inverse * t * curve.control.x +
      t ** 2 * curve.end.x,
    y:
      inverse ** 2 * curve.start.y +
      2 * inverse * t * curve.control.y +
      t ** 2 * curve.end.y
  }
}

export type DrainOrbPalette = {
  glow: number
  highlight: number
  mote: number
  trail: number
  sparkle: number
  head: number
  core: number
}

export const LEECH_LIFE_ORB_PALETTE: DrainOrbPalette = {
  glow: 0x4dffa6,
  highlight: 0xd8fff0,
  mote: 0xc8ffe4,
  trail: 0x7dffc0,
  sparkle: 0xe2fff0,
  head: 0x8affc9,
  core: 0xf3fff8
}

/**
 * Draws a life-drain orb at `progress` (0..1) along `curve`: a tapered glowing
 * stream, drifting motes, an optional trailing sparkle and a bright head that
 * fades on arrival. `motes` offsets are in progress units behind the head.
 */
export function drawDrainOrb(
  graphics: GameObjects.Graphics,
  curve: Parameters<typeof getQuadraticBezierPoint>[0],
  progress: number,
  sparkle: boolean,
  motes: readonly { offset: number; side: number }[],
  palette: DrainOrbPalette = LEECH_LIFE_ORB_PALETTE
) {
  const { Easing, Linear } = Phaser.Math
  const tail = Math.max(0, progress - 0.32)
  const stream: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= 8; i++) {
    const p = getQuadraticBezierPoint(
      curve,
      Easing.Sine.InOut(Linear(tail, progress, i / 8))
    )
    stream.push(new Phaser.Math.Vector2(p.x, p.y))
  }
  const streamFade = 1 - clamp01((progress - 0.8) / 0.2)
  // Tapered glow: thin and faint at the tail, wider and brighter near the head.
  for (let i = 1; i < stream.length; i++) {
    const k = i / (stream.length - 1)
    const a = stream[i - 1]
    const b = stream[i]
    graphics.lineStyle(1 + k * 6, palette.glow, (0.04 + k * 0.22) * streamFade)
    graphics.lineBetween(a.x, a.y, b.x, b.y)
    if (k > 0.5) {
      graphics.lineStyle(
        1 + (k - 0.5) * 3,
        palette.highlight,
        (k - 0.5) * 0.9 * streamFade
      )
      graphics.lineBetween(a.x, a.y, b.x, b.y)
    }
  }
  const head = getQuadraticBezierPoint(curve, Easing.Sine.InOut(progress))
  const before = getQuadraticBezierPoint(
    curve,
    Easing.Sine.InOut(Math.max(0, progress - 0.02))
  )
  const dirX = head.x - before.x
  const dirY = head.y - before.y
  const length = Math.hypot(dirX, dirY) || 1
  for (const mote of motes) {
    const t = progress - mote.offset
    if (t <= 0) continue
    const p = getQuadraticBezierPoint(curve, Easing.Sine.InOut(t))
    const drift = mote.side * (2 + mote.offset * 30)
    graphics.fillStyle(palette.mote, 0.9 * (1 - mote.offset / 0.4) * streamFade)
    graphics.fillCircle(
      p.x - (dirY / length) * drift,
      p.y + (dirX / length) * drift,
      1.6
    )
  }
  for (let i = 3; i >= 1; i--) {
    const t = progress - i * 0.07
    if (t <= 0) continue
    const p = getQuadraticBezierPoint(curve, Easing.Sine.InOut(t))
    graphics.fillStyle(palette.trail, 0.32 * (1 - i / 4))
    graphics.fillCircle(p.x, p.y, 4.5 - i)
  }
  if (sparkle && progress > 0.14) {
    const p = getQuadraticBezierPoint(curve, Easing.Sine.InOut(progress - 0.14))
    drawFourPointStar(graphics, p.x, p.y, 3.5, palette.sparkle, 0.85)
  }
  const arrival = 1 - clamp01((progress - 0.85) / 0.15)
  graphics.fillStyle(palette.glow, 0.3 * arrival)
  graphics.fillCircle(head.x, head.y, 8)
  graphics.fillStyle(palette.head, 0.95 * arrival)
  graphics.fillCircle(head.x, head.y, 4.5)
  graphics.fillStyle(palette.core, arrival)
  graphics.fillCircle(head.x, head.y, 2)
}

/** World-space anchors along the sprite origin's vertical axis within its trimmed frame. */
export function getSpriteVerticalAnchors(
  sprite: GameObjects.Sprite | undefined
) {
  if (!sprite?.active || !sprite.frame) return undefined
  const top = sprite.frame.y - sprite.displayOriginY
  const bottom = top + sprite.frame.height
  const matrix = sprite.getWorldTransformMatrix()
  const a = matrix.transformPoint(0, sprite.flipY ? -top : top)
  const b = matrix.transformPoint(0, sprite.flipY ? -bottom : bottom)
  return {
    x: (a.x + b.x) / 2,
    top: Math.min(a.y, b.y),
    center: (a.y + b.y) / 2
  }
}

function getShadowFrameCenter(shadow: GameObjects.Sprite) {
  const { frame } = shadow
  return {
    x:
      (frame.x + frame.width / 2 - shadow.displayOriginX) *
      (shadow.flipX ? -1 : 1),
    y:
      (frame.y + frame.height / 2 - shadow.displayOriginY) *
      (shadow.flipY ? -1 : 1)
  }
}

/** Height of a Pokemon's shadow under its image, at rest in its container. */
export const POKEMON_SHADOW_Y_OFFSET = 5

/** Center of the trimmed shadow frame in its parent container's coordinates. */
export function getShadowLocalCenter(shadow: GameObjects.Sprite) {
  const center = getShadowFrameCenter(shadow)
  return {
    x: shadow.x + center.x * shadow.scaleX,
    y: shadow.y + center.y * shadow.scaleY
  }
}

/** Adds a ground halo at the caster's shadow, with optional per-layer colors. */
export function addCasterHalo(
  args: AbilityAnimationArgs,
  x: number,
  y: number,
  duration: number,
  colors?:
    | number
    | { fill: number; outline: number; highlight: number; inner?: number }
) {
  const { scene, positionX, positionY, pokemonsOnBoard, delay = 0 } = args
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const halo = scene.add
    .graphics({ x, y: y + 5 })
    .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const palette =
    typeof colors === "number"
      ? { fill: colors, outline: colors, highlight: colors, inner: undefined }
      : (colors ?? {
          fill: 0x0878ff,
          outline: 0x21cfff,
          highlight: 0xbaffff,
          inner: undefined
        })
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
      const fade = clamp01(time / 70) * clamp01((duration - time) / 130)
      halo.clear()
      halo.fillStyle(palette.fill, fade * 0.36)
      halo.fillEllipse(0, 0, 82, 82 * GROUND_EFFECT_HEIGHT_RATIO)
      halo.lineStyle(3, palette.outline, fade * 0.95)
      halo.strokeEllipse(0, 0, 80, 80 * GROUND_EFFECT_HEIGHT_RATIO)
      halo.lineStyle(1.5, palette.highlight, fade * 0.65)
      halo.strokeEllipse(0, 0, 58, 58 * GROUND_EFFECT_HEIGHT_RATIO)
      if (palette.inner !== undefined) {
        halo.lineStyle(2, palette.inner, fade * 0.8)
        halo.strokeEllipse(0, 0, 38, 38 * GROUND_EFFECT_HEIGHT_RATIO)
      }
    },
    onComplete: () => halo.destroy()
  })
  halo.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}

/**
 * Adds a FILL-tinted copy of a Pokemon's image just above it in its container
 * (or just below it with `below`), hidden until synced. Returns undefined when
 * the image is missing or still the loading placeholder. The caller owns the
 * copy's cleanup.
 */
export function addPokemonTintOverlay(
  scene: AbilityAnimationArgs["scene"],
  pokemon: PokemonSprite | undefined,
  tint: number,
  below = false
) {
  const source = pokemon?.sprite
  if (!pokemon || !source?.active || source.texture.key === "loading_pokeball")
    return undefined
  const overlay = scene.add
    .sprite(source.x, source.y, source.texture.key, source.frame.name)
    .setTintMode(Phaser.TintModes.FILL)
    .setTint(tint)
    .setAlpha(0)
    .setVisible(false)
  pokemon.addAt(overlay, pokemon.getIndex(source) + (below ? 0 : 1))
  return overlay
}

/** Copies the source image's frame and transform onto a tint overlay, then applies alpha. */
export function syncPokemonTintOverlay(
  overlay: GameObjects.Sprite | undefined,
  source: GameObjects.Sprite | undefined,
  alpha: number
) {
  if (!overlay?.active || !source?.active) return
  overlay
    .setTexture(source.texture.key, source.frame.name)
    .setPosition(source.x, source.y)
    .setOrigin(source.originX, source.originY)
    .setScale(source.scaleX, source.scaleY)
    .setRotation(source.rotation)
    .setFlip(source.flipX, source.flipY)
    .setVisible(source.visible && alpha > 0)
    .setAlpha(alpha)
}

export interface PokemonRim {
  overlay: GameObjects.Sprite | undefined
  angle: number
  radius: number
  alpha: number
}

/**
 * Silhouette outline: FILL-tinted copies behind the image, one per direction
 * and layer. Pass the outer layer first so inner layers draw above it.
 */
export function addPokemonRims(
  scene: AbilityAnimationArgs["scene"],
  pokemon: PokemonSprite | undefined,
  layers: readonly { tint: number; radius: number; alpha: number }[],
  directions = 8
): PokemonRim[] {
  return layers.flatMap(({ tint, radius, alpha }, layer) =>
    Array.from({ length: directions }, (_, index) => ({
      overlay: addPokemonTintOverlay(scene, pokemon, tint, true),
      // Stagger each layer half a step so the outline has no gaps.
      angle: ((index + (layer % 2) / 2) * Math.PI * 2) / directions,
      radius,
      alpha
    }))
  )
}

/** Syncs rims onto the source image at `alpha`, each offset by `radiusOf(rim)`. */
export function syncPokemonRims(
  rims: readonly PokemonRim[],
  source: GameObjects.Sprite | undefined,
  alpha: number,
  radiusOf: (rim: PokemonRim) => number = (rim) => rim.radius
) {
  if (!source) return
  for (const rim of rims) {
    if (!rim.overlay) continue
    syncPokemonTintOverlay(rim.overlay, source, rim.alpha * alpha)
    const radius = radiusOf(rim)
    rim.overlay.setPosition(
      source.x + Math.cos(rim.angle) * radius,
      source.y + Math.sin(rim.angle) * radius
    )
  }
}

/** Center of the trimmed shadow frame in world coordinates. */
export function getShadowWorldCenter(shadow: GameObjects.Sprite) {
  const center = getShadowFrameCenter(shadow)
  return shadow.getWorldTransformMatrix().transformPoint(center.x, center.y)
}

/** The active Pokemon sprite standing on board cell (x, y), if any. */
export function findPokemonAt(
  pokemons: readonly PokemonSprite[],
  x: number,
  y: number
) {
  return pokemons.find(
    (pokemon) =>
      pokemon.active && pokemon.positionX === x && pokemon.positionY === y
  )
}

/**
 * Screen points of the caster's and target's cells, undefined when the caster
 * is off the board. Without another board cell to aim at, `hasTarget` is false
 * and `target` is the caster's cell.
 */
export function getCastCells(args: AbilityAnimationArgs) {
  const { positionX, positionY, targetX, targetY, flip } = args
  if (!isBoardCell(positionX, positionY)) return
  const hasTarget =
    isBoardCell(targetX, targetY) &&
    (targetX !== positionX || targetY !== positionY)
  const caster = transformEntityCoordinates(positionX, positionY, flip)
  const target = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : caster
  return { caster, target, hasTarget }
}

const FULL_SIZE_STARS = 3

/**
 * Size of an effect from its caster's stars and AP: the square root of a power
 * that doubles with each star and grows with AP, so the area of the effect
 * follows the power. Capped at 1, the size of a 3-star caster without AP (also
 * used without a sprite). AP can go down to -100, so its part is floored to
 * keep the effect visible.
 */
export function getScalingFactor(
  caster: PokemonSprite | undefined,
  ap: number
) {
  const starLevel = caster?.pokemon?.stars ?? FULL_SIZE_STARS
  const power =
    2 ** (starLevel - FULL_SIZE_STARS) * Math.max(0.25, 1 + ap / 100)
  return Math.min(1, Math.sqrt(power))
}

/** World center of a Pokemon's visible shadow, or `fallback` when it has none. */
export function getPokemonGroundPoint(
  pokemon: PokemonSprite | null | undefined,
  fallback: { x: number; y: number }
): { x: number; y: number } {
  const shadow = pokemon?.active ? pokemon.shadow : undefined
  return shadow?.active && shadow.frame
    ? getShadowWorldCenter(shadow)
    : fallback
}

/**
 * Runs a procedural effect drawn on Graphics layers created at `depths` (in
 * that order) and redrawn from one counter tween: on every frame the layers are
 * cleared (unless `clear` is false), then `onUpdate` gets the elapsed time in ms
 * and the progress in [0, 1]. The first layer owns the effect: it alone joins
 * `abilitiesVfxGroup`, and destroying it (on completion or when the group is
 * cleared) stops the tween and destroys the other layers and the `companions`,
 * read at that moment so the caller may push to the array later.
 */
export function addProceduralEffect<const D extends readonly number[]>(
  scene: AbilityAnimationArgs["scene"],
  options: {
    depths: D
    duration: number
    delay?: number
    clear?: boolean
    companions?: ({ destroy(): unknown } | null | undefined)[]
    onUpdate: (elapsed: number, progress: number) => void
    onComplete?: () => void
  }
): { [K in keyof D]: GameObjects.Graphics } {
  const { duration, clear = true, companions = [] } = options
  const layers = options.depths.map((depth) =>
    scene.add.graphics().setDepth(depth)
  )
  const owner = layers[0]
  scene.abilitiesVfxGroup?.add(owner)

  const tween = scene.tweens.addCounter({
    from: 0,
    to: duration,
    duration,
    delay: Math.max(0, options.delay ?? 0),
    onUpdate: (counter) => {
      if (!owner.active) return
      if (clear) layers.forEach((layer) => layer.clear())
      const elapsed = counter.getValue() ?? 0
      options.onUpdate(elapsed, duration > 0 ? elapsed / duration : 1)
    },
    onComplete: () => {
      options.onComplete?.()
      owner.destroy()
    }
  })

  owner.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    layers.slice(1).forEach((layer) => layer.destroy())
    companions.forEach((companion) => companion?.destroy())
  })
  return layers as { [K in keyof D]: GameObjects.Graphics }
}

/** One frame duration unit of `durations.json` (1/36 s), in ms. */
export const DURATION_UNIT_MS = 1000 / 36

/**
 * Times in ms at which moments of the caster's ability sprite happen, played
 * at the speed the caster's sprite uses (`getAbilityAnimTimeScale`): the
 * ability's base speed-up, then compressed to fit one attack slot.
 * `spriteDuration` and `frameTimes` are at natural speed, in ms.
 */
export function getSpriteFrameTimes(
  caster: PokemonSprite | undefined,
  ability: Ability,
  spriteDuration: number,
  frameTimes: number[]
) {
  const pokemon = caster?.pokemon
  const attackSpeed = pokemon
    ? getAttackSpeed(
        pokemon.speed ?? 0,
        "status" in pokemon && pokemon.status.paralysis
      )
    : 0
  const timeScale = getAbilityAnimTimeScale(
    spriteDuration,
    attackSpeed,
    ability
  )
  return frameTimes.map((time) => time / timeScale)
}

/**
 * Ground point (visible shadow) and body top/center of a Pokemon in world
 * coordinates. Without a sprite, the body spans `fallbackHeight` above the ground.
 */
export function getPokemonAnchors(
  pokemon: PokemonSprite | null | undefined,
  fallback: { x: number; y: number },
  fallbackHeight = 50
) {
  const ground = getPokemonGroundPoint(pokemon, fallback)
  const body = getSpriteVerticalAnchors(pokemon?.sprite)
  return {
    x: ground.x,
    y: ground.y,
    top: body?.top ?? ground.y - fallbackHeight,
    center: body?.center ?? ground.y - fallbackHeight / 2
  }
}

/** Combat board bounds in world coordinates; positive padding insets every edge. */
export function getBoardBounds(flip: boolean, padding = 0) {
  const [left, rowA] = transformEntityCoordinates(0, 0, flip)
  const [right, rowB] = transformEntityCoordinates(
    BOARD_WIDTH - 1,
    BOARD_HEIGHT - 1,
    flip
  )
  return new Phaser.Geom.Rectangle(
    left - CELL_WIDTH / 2 + padding,
    Math.min(rowA, rowB) - CELL_HEIGHT / 2 + padding,
    right - left + CELL_WIDTH - padding * 2,
    Math.abs(rowB - rowA) + CELL_HEIGHT - padding * 2
  )
}

/** Projects the standard elevated beam origin to the board edge, allowing off-board endpoints. */
export function getBoardBeamLine(
  args: Pick<
    AbilityAnimationArgs,
    "positionX" | "positionY" | "targetX" | "targetY" | "flip"
  >
) {
  const { positionX, positionY, targetX, targetY, flip } = args
  if (
    !Number.isFinite(targetX) ||
    !Number.isFinite(targetY) ||
    (targetX === -1 && targetY === -1)
  )
    return null

  const [x, anchorY] = transformEntityCoordinates(positionX, positionY, flip)
  const [tx, ty] = transformEntityCoordinates(targetX, targetY, flip)
  if (tx === x && ty === anchorY) return null
  const angle = Math.atan2(ty - anchorY, tx - x)
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  const bounds = getBoardBounds(flip)
  const y = anchorY - 20
  let length = Infinity
  if (dx > 0) length = Math.min(length, (bounds.right - x) / dx)
  if (dx < 0) length = Math.min(length, (bounds.left - x) / dx)
  if (dy > 0) length = Math.min(length, (bounds.bottom - y) / dy)
  if (dy < 0) length = Math.min(length, (bounds.top - y) / dy)
  return { x, y, angle, dx, dy, length: Math.max(0, length), bounds }
}

/** Arrival time at a world-space point projected onto a beam with a unit direction. */
export function getBeamImpactArrival(
  line: { x: number; y: number; dx: number; dy: number; length: number },
  x: number,
  y: number,
  travelDuration: number
) {
  const distance = Math.max(0, (x - line.x) * line.dx + (y - line.y) * line.dy)
  return travelDuration * clamp01(distance / Math.max(1, line.length))
}

/** Strokes a segmented elliptical arc in the graphics object's coordinates. */
export function drawEllipseArc(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  startAngle: number,
  endAngle: number,
  color: number,
  alpha: number,
  width: number,
  segments = 20
) {
  graphics.lineStyle(width, color, alpha)
  graphics.beginPath()
  for (let step = 0; step <= segments; step++) {
    const angle = startAngle + ((endAngle - startAngle) * step) / segments
    const pointX = x + Math.cos(angle) * radiusX
    const pointY = y + Math.sin(angle) * radiusY
    if (step === 0) graphics.moveTo(pointX, pointY)
    else graphics.lineTo(pointX, pointY)
  }
  graphics.strokePath()
}

/** Draws local-space arcs around a beam contact; rotate the graphics with the beam. */
export function drawBeamImpactArcs(
  graphics: GameObjects.Graphics,
  elapsed: number,
  expansion: number,
  alpha: number,
  color: number
) {
  for (let ring = 0; ring < 3; ring++) {
    const radius = (23 + ring * 7) * expansion
    const center = 4 + ring * 4
    for (let segment = 0; segment < 3; segment++) {
      const angle = (segment * Math.PI * 2) / 3 + elapsed / 500 + ring * 0.3
      const halfArc = 0.76 - ring * 0.04
      const points: Phaser.Math.Vector2[] = []
      for (const side of [-1, 1]) {
        for (let step = 0; step <= 16; step++) {
          const progress = side === -1 ? step / 16 : 1 - step / 16
          const theta = angle + halfArc * (progress * 2 - 1)
          const thickness = ((7 - ring) / 2) * Math.sin(Math.PI * progress)
          const r = radius + side * thickness
          points.push(
            new Phaser.Math.Vector2(
              center + Math.cos(theta) * r * 0.64,
              Math.sin(theta) * r
            )
          )
        }
      }
      graphics.fillStyle(color, alpha)
      graphics.fillPoints(points, true)
    }
  }
}

/** Draws a WebGL alpha mask feathered at the board edges the beam exits. */
export function drawBoardEdgeMask(
  mask: GameObjects.Graphics,
  bounds: Phaser.Geom.Rectangle,
  dx: number,
  dy: number
) {
  const { left, right, top, bottom } = bounds
  const feather = 24
  const xs = [
    left,
    left + (dx < -0.000001 ? feather : 0),
    right - (dx > 0.000001 ? feather : 0),
    right
  ]
  const ys = [
    top,
    top + (dy < -0.000001 ? feather : 0),
    bottom - (dy > 0.000001 ? feather : 0),
    bottom
  ]
  const alpha = (x: number, y: number) =>
    Math.min(
      dx < -0.000001 ? (x - left) / feather : 1,
      dx > 0.000001 ? (right - x) / feather : 1,
      dy < -0.000001 ? (y - top) / feather : 1,
      dy > 0.000001 ? (bottom - y) / feather : 1,
      1
    )
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      const x = xs[column]
      const y = ys[row]
      const width = xs[column + 1] - x
      const height = ys[row + 1] - y
      if (width === 0 || height === 0) continue
      mask.fillGradientStyle(
        0xffffff,
        0xffffff,
        0xffffff,
        0xffffff,
        alpha(x, y),
        alpha(x + width, y),
        alpha(x, y + height),
        alpha(x + width, y + height)
      )
      mask.fillRect(x, y, width, height)
    }
  }
}

/** Returns unique valid cells of `data[key]` in payload order, considering at most one board's worth. */
export function getImpactCells(
  data: AbilityAnimationArgs["data"],
  key = "targets"
) {
  const targets: unknown = data?.[key]
  if (!Array.isArray(targets)) return []
  const seen = new Set<number>()
  return targets
    .slice(0, BOARD_WIDTH * BOARD_HEIGHT)
    .filter((cell): cell is { x: number; y: number } => {
      if (!isBoardCellObject(cell)) return false
      const { x, y } = cell
      const key = y * BOARD_WIDTH + x
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

/** Returns unique valid ally cells in payload order, excluding the caster. */
export function getSurgeAllies(
  data: AbilityAnimationArgs["data"],
  casterX: number,
  casterY: number
) {
  const cells: unknown = data.allies
  if (!Array.isArray(cells)) return []

  const seen = new Set<number>()
  const allies: { x: number; y: number }[] = []
  for (const cell of cells.slice(0, BOARD_WIDTH * BOARD_HEIGHT)) {
    if (!isBoardCellObject(cell)) continue
    const { x, y } = cell
    if (x === casterX && y === casterY) continue
    const key = y * BOARD_WIDTH + x
    if (seen.has(key)) continue
    seen.add(key)
    allies.push({ x, y })
    if (allies.length >= 48) break
  }
  return allies
}

export type SurgeCue = {
  x: number
  y: number
  delay: number
  isCaster: boolean
  /** Shifts the motion of an ally's cue from the others'. */
  phase: number
}

/**
 * Plays the cue of a terrain on its caster, then on each ally of `data.allies` in
 * a wave that reaches the closest first.
 */
export function playSurge(
  { scene, positionX, positionY, flip, delay, data }: AbilityAnimationArgs,
  playCue: (scene: AbilityAnimationArgs["scene"], cue: SurgeCue) => void
) {
  const baseDelay = Math.max(0, delay ?? 0)
  const [x, y] = transformEntityCoordinates(positionX, positionY, flip)
  playCue(scene, { x, y, delay: baseDelay, isCaster: true, phase: 0 })

  getSurgeAllies(data, positionX, positionY).forEach((ally, index) => {
    const [x, y] = transformEntityCoordinates(ally.x, ally.y, flip)
    const wave = Math.min(
      160,
      distanceE(positionX, positionY, ally.x, ally.y) * 22
    )
    playCue(scene, {
      x,
      y,
      delay: baseDelay + 110 + wave,
      isCaster: false,
      phase: index * 0.48
    })
  })
}

function scheduleAbilityStart(
  scene: AbilityAnimationArgs["scene"],
  delay: number,
  start: () => void
) {
  if ("stepPreviewFrame" in scene) {
    scene.time.delayedCall(delay, start)
  } else {
    setTimeout(start, delay)
  }
}

/** Draws the small coin motif at the graphics object's local origin. */
export function drawGoldCoin(graphics: GameObjects.Graphics) {
  graphics.fillStyle(0xffc629, 0.98)
  graphics.fillEllipse(0, 0, 10, 14)
  graphics.lineStyle(1.5, 0xffffae, 0.95)
  graphics.strokeEllipse(0, 0, 10, 14)
  graphics.lineStyle(1, 0xf18a12, 0.9)
  graphics.strokeEllipse(0, 0, 5, 9)
}

/** Draws a Flower Trick petal at the graphics object's local origin. */
export function drawFlowerPetal(graphics: GameObjects.Graphics, color: number) {
  graphics.fillStyle(color)
  graphics.fillEllipse(0, 0, 6, 11)
  graphics.fillStyle(0xffeff2, 0.65).fillEllipse(-1, -1.5, 2, 5)
}

export type TweenAnimationMakerOptions = {
  duration?: number
  ease?: string | ((v: number) => number)
  hitAnim?: AbilityAnimation | AbilityAnimation[]
  tweenProps?: Record<string, any>
  startCoords?: AbilityCoordinates
  endCoords?: AbilityCoordinates
  startPositionOffset?: [number, number]
  endPositionOffset?: [number, number]
  startPosition?: [number, number]
  destroyOnTweenComplete?: boolean
}

/** px a melee hit is moved from the body center toward its attacker. */
const MELEE_HIT_ATTACKER_BIAS = 4

export function displayHit(
  scene: GameScene | DebugScene,
  hitSpriteTypes: HitSprite | HitSprite[],
  x: number,
  y: number,
  flip: boolean,
  attackerOrientation?: Orientation,
  /** Screen px per art pixel: an auto attack's hit grows with its attacker's ATK. */
  scale = ART_SCALE
) {
  const hitSpriteType = Array.isArray(hitSpriteTypes)
    ? pickRandomIn(hitSpriteTypes)
    : hitSpriteTypes
  const pixelArt = pixelHitArts[hitSpriteType]
  if (!pixelArt) {
    logger.warn(`Missing hit art: ${hitSpriteType}`)
    return
  }

  // No random scatter: a melee hit sits on the body, nudged toward the side the attacker strikes from;
  // a ranged hit (no attacker orientation) sits exactly where the projectile landed.
  let hitX = x
  let hitY = y
  if (attackerOrientation) {
    const [directionX, directionY] = OrientationVector[attackerOrientation]
    const bias = MELEE_HIT_ATTACKER_BIAS / Math.hypot(directionX, directionY)
    hitX -= directionX * bias
    hitY += (flip ? -directionY : directionY) * bias
  }
  playPixelEffect(
    scene,
    pixelArt,
    hitX,
    hitY,
    DEPTH.HIT_FX_ABOVE_POKEMON,
    0,
    0,
    scale
  )
}

export function addAbilitySprite(
  scene: GameScene | DebugScene,
  ability: Ability | string,
  ap: number,
  position: number[],
  options: AbilityAnimationOptions = {}
) {
  const frame = options.frame ?? `${ability}/000.png`
  const textureKey = options.textureKey ?? "abilities"

  if (
    !scene.textures.exists(textureKey) ||
    !scene.textures.get(textureKey).has(frame)
  ) {
    logger.warn(`Missing frame "${frame}" in texture "${textureKey}"`)
    return null
  }

  if (ability && !scene.anims.exists(ability)) {
    logger.warn(`Missing animation: ${ability}`)
    return null
  }

  const sprite = scene.add.sprite(position[0], position[1], textureKey, frame)
  scene.abilitiesVfxGroup?.add(sprite)

  const {
    origin,
    scale,
    depth,
    tint,
    tintMode,
    rotation,
    angle,
    alpha,
    flipX,
    flipY,
    destroyOnComplete = true,
    animOptions = {}
  } = options
  sprite.setOrigin(
    ...(Array.isArray(origin)
      ? origin
      : origin !== undefined
        ? [origin]
        : [0.5, 0.5])
  )
  const apScaling = options.apScaling !== false ? 1 + ap / 200 : 1
  const scaleX = max(10)(
    (Array.isArray(scale) ? scale[0] : (scale ?? 2)) * apScaling
  )
  const scaleY = max(10)(
    (Array.isArray(scale) ? scale[1] : (scale ?? 2)) * apScaling
  )
  sprite.setScale(scaleX, scaleY)
  sprite.setDepth(depth ?? DEPTH.ABILITY)
  if (tintMode) sprite.setTintMode(tintMode)
  if (tint) sprite.setTint(tint)
  if (rotation !== undefined) sprite.setRotation(rotation)
  if (angle !== undefined) sprite.setAngle(angle)
  if (alpha !== undefined) sprite.setAlpha(alpha)
  if (flipX) sprite.flipX = true
  if (flipY) sprite.flipY = true
  if (destroyOnComplete) {
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      sprite.destroy()
    })
  }

  if (ability) sprite.play({ key: ability, ...animOptions })
  return sprite
}

export const staticAnimation: AbilityAnimationMaker<{ x: number; y: number }> =
  (options) => (args) => {
    let rotation = options.rotation
    if (options?.oriented) {
      const coordinates = transformEntityCoordinates(
        args.positionX,
        args.positionY,
        args.flip
      )
      coordinates[0] += options?.positionOffset?.[0] ?? 0
      coordinates[1] += options?.positionOffset?.[1] ?? 0
      const coordinatesTarget = transformEntityCoordinates(
        args.targetX,
        args.targetY,
        args.flip
      )
      rotation = angleBetween(coordinates, coordinatesTarget) + (rotation ?? 0)
    }

    const delay = options.delay ?? args.delay ?? 0
    return new Promise<GameObjects.Sprite | null>((resolve) => {
      scheduleAbilityStart(args.scene, delay, () => {
        resolve(
          addAbilitySprite(
            args.scene,
            options.ability ?? args.ability,
            args.ap,
            [
              options.x + (options?.positionOffset?.[0] ?? 0),
              options.y + (options?.positionOffset?.[1] ?? 0)
            ],
            { ...options, rotation }
          )
        )
      })
    })
  }

export const onCaster: AbilityAnimationMaker = (options) => (args) => {
  const [x, y] = transformEntityCoordinates(
    args.positionX,
    args.positionY,
    args.flip
  )
  return staticAnimation({ x, y, ...options })(args)
}

export const onTarget: AbilityAnimationMaker = (options) => (args) => {
  const [x, y] = transformEntityCoordinates(
    args.targetX,
    args.targetY,
    args.flip
  )
  return staticAnimation({ x, y, ...options })(args)
}

export const onCasterScale1 = onCaster({ scale: 1 })
export const onCasterScale2 = onCaster({ scale: 2 })
export const onCasterScale3 = onCaster({ scale: 3 })
export const onCasterScale4 = onCaster({ scale: 4 })
export const onTargetScale1 = onTarget({ scale: 1 })
export const onTargetScale2 = onTarget({ scale: 2 })
export const onTargetScale3 = onTarget({ scale: 3 })
export const onTargetScale4 = onTarget({ scale: 4 })

export const onSprite =
  (
    handler: (
      args: AbilityAnimationArgs & {
        casterSprite?: PokemonSprite
        targetSprite?: PokemonSprite
      }
    ) => void
  ) =>
  (args) => {
    const casterSprite = findPokemonAt(
      args.pokemonsOnBoard,
      args.positionX,
      args.positionY
    )
    const targetSprite = findPokemonAt(
      args.pokemonsOnBoard,
      args.targetX,
      args.targetY
    )
    handler({ casterSprite, targetSprite, ...args })
  }

const parseCoordinates = (
  coords: AbilityCoordinates,
  args: AbilityAnimationArgs
): [number, number, boolean?] => {
  if (coords === "caster") {
    return [args.positionX, args.positionY, args.flip]
  } else if (coords === "target") {
    return [args.targetX, args.targetY, args.flip]
  }
  return coords
}

export const tweenAnimation: AbilityAnimationMaker<TweenAnimationMakerOptions> =
  (options = {}) =>
  (args) => {
    const { scene, flip } = args
    let { rotation } = options
    const [startRow, startCol, startFlip] = parseCoordinates(
      options.startCoords ?? "caster",
      args
    )
    const delay = options.delay ?? args.delay ?? 0
    scheduleAbilityStart(scene, delay, () => {
      const startPosition =
        options.startPosition ||
        transformEntityCoordinates(startRow, startCol, startFlip ?? flip).map(
          (coord, i) => coord + (options.startPositionOffset?.[i] ?? 0)
        )

      if (options?.oriented) {
        const coordinates = transformEntityCoordinates(
          args.positionX,
          args.positionY,
          args.flip
        )
        const coordinatesTarget = transformEntityCoordinates(
          args.targetX,
          args.targetY,
          args.flip
        )
        rotation =
          angleBetween(coordinates, coordinatesTarget) + (rotation ?? 0)
      }

      const sprite = addAbilitySprite(
        scene,
        options.ability ?? args.ability,
        args.ap,
        startPosition,
        {
          destroyOnComplete: false,
          ...options,
          rotation
        }
      )
      if (!sprite) return null

      const tweenConfig: Phaser.Types.Tweens.TweenBuilderConfig = {
        targets: sprite,
        duration: options.duration || 500,
        ease: options.ease || "linear",
        onComplete: () => {
          if (options.destroyOnTweenComplete !== false) sprite?.destroy()
          if (options.hitAnim) {
            if (Array.isArray(options.hitAnim)) {
              options.hitAnim.forEach((anim) => {
                anim(args)
              })
            } else options.hitAnim(args)
          }
        },
        ...(options.tweenProps ?? {})
      }

      const tween = scene.tweens.add(tweenConfig)
      if ("stepPreviewFrame" in scene) {
        sprite.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
      }
    })
  }

export const projectile: AbilityAnimationMaker<
  TweenAnimationMakerOptions & {
    orientation?: Orientation | true
    distance?: number
    easeX?: string | ((v: number) => number)
    easeY?: string | ((v: number) => number)
    projectileSpeed?: number
  }
> =
  (options = {}) =>
  (args) => {
    let {
      startCoords,
      endCoords,
      oriented,
      rotation,
      distance,
      orientation,
      projectileSpeed,
      duration
    } = options

    let endPosition: [number, number]
    if (distance !== undefined || orientation !== undefined) {
      let ox: number, oy: number
      if (endCoords !== undefined) {
        ;[ox, oy] = parseCoordinates(endCoords ?? "caster", args)
      } else {
        ;[ox, oy] = parseCoordinates(startCoords ?? "caster", args)
      }

      let dx: number, dy: number
      if (options.orientation !== undefined) {
        ;[dx, dy] =
          OrientationVector[
            options.orientation === true
              ? args.orientation
              : options.orientation
          ]
      } else {
        const angleToTarget = Math.atan2(
          args.targetY - args.positionY,
          args.targetX - args.positionX
        )
        dx = Math.cos(angleToTarget)
        dy = Math.sin(angleToTarget)
      }
      endPosition = transformEntityCoordinates(
        ox + dx * (distance ?? 12),
        oy + dy * (distance ?? 12),
        args.flip
      )

      if (oriented) {
        rotation = angleBetween([dx, -dy], [0, 0]) + (rotation ?? 0)
        oriented = false
      }
    } else {
      const [endX, endY, endFlip] = parseCoordinates(
        endCoords ?? "target",
        args
      )
      const [ox, oy] = parseCoordinates(startCoords ?? "caster", args)
      distance = distanceM(ox, oy, endX, endY)
      endPosition = transformEntityCoordinates(endX, endY, endFlip ?? args.flip)
    }

    endPosition[0] += options.endPositionOffset?.[0] ?? 0
    endPosition[1] += options.endPositionOffset?.[1] ?? 0

    if (projectileSpeed !== undefined && duration === undefined) {
      duration = Math.round(((distance ?? 12) * 1000) / projectileSpeed)
    }

    return tweenAnimation({
      ...options,
      oriented,
      duration,
      rotation,
      startCoords,
      endCoords,
      tweenProps: {
        x: {
          value: endPosition[0],
          ease: options.easeX ?? options.ease ?? "linear"
        },
        y: {
          value: endPosition[1],
          ease: options.easeY ?? options.ease ?? "linear"
        },
        ...(options.tweenProps ?? {})
      }
    })(args)
  }

export const skyfall: AbilityAnimationMaker<TweenAnimationMakerOptions> =
  (options) => (args) => {
    return projectile({
      startCoords: [args.targetX, 9, false],
      ...options
    })(args)
  }

export const parabolicProjectile: AbilityAnimationMaker<
  TweenAnimationMakerOptions & {
    peakHeight?: number
    onProjectileLand?: (
      projectile: GameObjects.Sprite,
      args: AbilityAnimationArgs
    ) => void
  }
> =
  (options = {}) =>
  async (args) => {
    const { scene, ap, positionX, positionY, targetX, targetY, flip } = args
    const delay = options.delay ?? args.delay ?? 0
    if (delay) await wait(delay)
    let [startX, startY] = transformEntityCoordinates(
      positionX,
      positionY,
      flip
    )
    startX += options.startPositionOffset?.[0] ?? 0
    startY += options.startPositionOffset?.[1] ?? 0

    let [endX, endY] = transformEntityCoordinates(targetX, targetY, flip)
    endX += options.endPositionOffset?.[0] ?? 0
    endY += options.endPositionOffset?.[1] ?? 0

    const projectile = addAbilitySprite(
      scene,
      options.ability ?? args.ability,
      ap,
      [startX, startY],
      {
        destroyOnComplete: false,
        ...options
      }
    )
    if (!projectile) return null

    const peakHeight = options.peakHeight ?? 150
    scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: options.duration || 1000,
      ease: options.ease || "linear",
      onUpdate: (tween) => {
        const t = tween.getValue() // Progress from 0 to 1
        if (t === null) return

        // Linear interpolation for X
        projectile.x = startX + (endX - startX) * t

        // Parabolic formula for Y: y = startY + displacement + arc height
        // The term (4 * peakHeight * t * (1 - t)) creates a perfect parabola peak at t = 0.5
        const heightOffset = 4 * peakHeight * t * (1 - t)
        projectile.y =
          Phaser.Math.Interpolation.Linear([startY, endY], t) - heightOffset

        if (options.tweenProps?.rotation) {
          projectile.rotation = Phaser.Math.Interpolation.Linear(
            [0, options.tweenProps.rotation],
            t
          )
        }
      },
      onComplete: () => {
        if (options.destroyOnTweenComplete !== false) {
          projectile.destroy()
        }
        options.onProjectileLand?.(projectile, args)
        if (options.hitAnim) {
          if (Array.isArray(options.hitAnim)) {
            options.hitAnim.forEach((anim) => {
              anim(args)
            })
          } else options.hitAnim(args)
        }
      },
      ...(options.tweenProps ?? {})
    })
    return projectile
  }

export function followDashMovement(
  args: AbilityAnimationArgs,
  spawnTrail: (x: number, y: number, angle: number) => void
) {
  const { scene, positionX, positionY, targetX, targetY, flip } = args
  if (targetX < 0 || targetY < 0) return

  const [startX, startY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetScreenX, targetScreenY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
  const casterSprite =
    findPokemonAt(args.pokemonsOnBoard, positionX, positionY) ??
    args.pokemonsOnBoard.reduce<PokemonSprite | undefined>(
      (closest, pokemon) => {
        if (!closest) return pokemon
        return Math.hypot(pokemon.x - startX, pokemon.y - startY) <
          Math.hypot(closest.x - startX, closest.y - startY)
          ? pokemon
          : closest
      },
      undefined
    )
  if (!casterSprite) return

  const initialPosition = [casterSprite.x, casterSprite.y] as const
  const initialDistance = Math.hypot(
    initialPosition[0] - startX,
    initialPosition[1] - startY
  )
  if (initialDistance > CELL_WIDTH * 4) return

  const direction = Math.atan2(targetScreenY - startY, targetScreenX - startX)

  let finished = false
  let movementStarted = casterSprite.moveManager.isRunning
  let lastTrailTime = scene.time.now - 50
  let previousX = casterSprite.x
  let previousY = casterSprite.y
  const startedAt = scene.time.now
  const cleanup = () => {
    if (finished) return
    finished = true
    scene.events.off(Phaser.Scenes.Events.UPDATE, onSceneUpdate)
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onSceneShutdown)
  }
  const onSceneShutdown = () => {
    cleanup()
  }
  const onSceneUpdate = (time: number) => {
    if (!casterSprite.active) {
      cleanup()
      return
    }

    if (casterSprite.moveManager.isRunning) {
      movementStarted = true
      if (time - lastTrailTime >= 40) {
        const dx = casterSprite.x - previousX
        const dy = casterSprite.y - previousY
        const trailAngle =
          Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : direction
        spawnTrail(casterSprite.x, casterSprite.y, trailAngle)
        previousX = casterSprite.x
        previousY = casterSprite.y
        lastTrailTime = time
      }
    } else if (
      movementStarted ||
      casterSprite.positionX !== positionX ||
      casterSprite.positionY !== positionY ||
      time - startedAt >= 180
    ) {
      cleanup()
    }
  }

  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onSceneShutdown)
  scene.events.on(Phaser.Scenes.Events.UPDATE, onSceneUpdate)
}

type PathAnimationMakerOptions = {
  duration?: number
  ease?: string | ((v: number) => number)
  sprite?: GameObjects.Sprite
  finishAnim?: AbilityAnimation | AbilityAnimation[]
  tweenProps?: Record<string, any>
  path: Phaser.Curves.Curve
  destroyOnTweenComplete?: boolean
  initSprite?: (sprite: GameObjects.Sprite) => void
}

export const pathAnimation: AbilityAnimationMaker<PathAnimationMakerOptions> =
  (options) => (args) => {
    const { scene } = args
    let { rotation } = options
    const delay = options.delay ?? args.delay ?? 0
    setTimeout(() => {
      const follower = { t: 0, vec: new Phaser.Math.Vector2() }
      const { x: startX, y: startY } = options.path.getStartPoint()
      let lastX = startX,
        lastY = startY

      const sprite =
        options.sprite ??
        addAbilitySprite(
          scene,
          options.ability ?? args.ability,
          args.ap,
          [startX, startY],
          {
            destroyOnComplete: false,
            ...options,
            rotation
          }
        )
      if (!sprite) return null
      if (options.initSprite) options.initSprite(sprite)

      const tweenConfig: Phaser.Types.Tweens.TweenBuilderConfig = {
        targets: follower,
        duration: options.duration || 500,
        ease: options.ease || "linear",
        t: 1,
        onUpdate: () => {
          options.path.getPointAt(follower.t, follower.vec)
          sprite.setPosition(follower.vec.x, follower.vec.y)
          if (options?.oriented) {
            rotation =
              angleBetween([lastX, lastY], [follower.vec.x, follower.vec.y]) +
              (options.rotation ?? 0)
            sprite.setRotation(rotation)
          }
          lastX = follower.vec.x
          lastY = follower.vec.y
        },
        onComplete: () => {
          if (options.destroyOnTweenComplete !== false) sprite?.destroy()
          if (options.finishAnim) {
            if (Array.isArray(options.finishAnim)) {
              options.finishAnim.forEach((anim) => {
                anim(args)
              })
            } else {
              options.finishAnim(args)
            }
          }
        },
        ...(options.tweenProps ?? {})
      }

      scene.tweens.add(tweenConfig)
    }, delay)
  }

export const shakeCamera: AbilityAnimationMaker<{
  duration?: number
  intensity?: number
}> =
  (options) =>
  ({ scene }) =>
    setTimeout(() => scene.shakeCamera(options), options.delay ?? 0)

export const poppingIcon: AbilityAnimationMaker<
  TweenAnimationMakerOptions & { maxScale: number }
> = (options) => (args) =>
  tweenAnimation({
    ...options,
    startCoords:
      options.startCoords === "target"
        ? [args.targetX, args.targetY]
        : [args.positionX, args.positionY],
    ease: Phaser.Math.Easing.Cubic.Out,
    scale: options.scale ?? 0.25,
    tweenProps: { scale: options?.maxScale ?? 3, ...(options.tweenProps ?? {}) }
  })(args)

// Pixel flames from the FIRE ability sprite: frame 0 is the spawn spark (a
// white disc shown where a fire starts), frames 1–8 one flame's life from spark
// through full flames (3–6) to a wisp. Pool them with `createFlamePool`.
export const FLAME_FRAME_COUNT = 8
export const FLAME_LOOP_FIRST = 2
export const FLAME_LOOP_FRAMES = 4
export const FLAME_LOOP_MS = 70
export const FLAME_ORIGIN_Y = 23 / 24
export const FIRE_SPARK_FRAME = "FIRE/000.png"

/** Atlas frame of the FIRE sprite for flame frame `index` (0–7). */
export function getFlameFrameName(index: number) {
  return `FIRE/${String(index + 1).padStart(3, "0")}.png`
}

/** Frame for a flame that lives once, `age` going from 0 to 1. */
export function getLifeFrame(age: number) {
  return Math.min(FLAME_FRAME_COUNT - 1, Math.floor(age * FLAME_FRAME_COUNT))
}

/** Frame for a flame that keeps burning. */
export function getLoopFrame(elapsed: number, offset: number) {
  return (
    FLAME_LOOP_FIRST +
    (Math.floor(elapsed / FLAME_LOOP_MS + offset) % FLAME_LOOP_FRAMES)
  )
}

/** Fixed set of flame images at one depth, shown in draw order each update. */
export function createFlamePool(
  scene: Phaser.Scene,
  depth: number,
  size: number,
  companions: { destroy(): unknown }[]
) {
  const images: GameObjects.Image[] = []
  if (scene.textures.get("abilities").has(getFlameFrameName(0))) {
    for (let index = 0; index < size; index++) {
      const image = scene.add
        .image(0, 0, "abilities", getFlameFrameName(0))
        .setOrigin(0.5, FLAME_ORIGIN_Y)
        .setDepth(depth)
        .setVisible(false)
      images.push(image)
      companions.push(image)
    }
  }
  let next = 0
  return {
    begin() {
      next = 0
    },
    draw(
      x: number,
      y: number,
      frame: number,
      scale: number,
      flipX = false,
      alpha = 1
    ) {
      const image = images[next++]
      if (!image?.active) return
      image
        .setPosition(Math.round(x / 2) * 2, Math.round(y / 2) * 2)
        .setFrame(getFlameFrameName(frame))
        .setScale(scale)
        .setFlipX(flipX)
        .setAlpha(alpha)
        .setVisible(true)
    },
    end() {
      for (; next < images.length; next++) images[next]?.setVisible(false)
    }
  }
}
