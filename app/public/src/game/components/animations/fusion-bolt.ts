import Phaser from "phaser"
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CELL_HEIGHT,
  CELL_WIDTH
} from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Orientation, OrientationFlip } from "../../../../../types/enum/Game"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addAbilitySprite,
  addCasterHalo,
  GROUND_EFFECT_HEIGHT_RATIO,
  getQuadraticBezierPoint,
  isBoardCell
} from "./helpers"

const TRAVEL_DURATION = 250
const CASTER_AURA_DURATION = 150
const IMPACT_DOME_DURATION = 610
const DOME_RISE_DURATION = 175
const IMPACT_FADE_START = 270
const IMPACT_LIGHTNING_DURATION = 480
const IMPACT_LIGHTNING_FADE_START = 270
const DOME_SHELL_SCALE = 0.94
const GROUND_HALO_RADIUS_X_CELLS = 1.5
const IMPACT_LIGHTNING_INTERVAL = 38
const IMPACT_LIGHTNING_ANIMATION_DURATION = 190
const IMPACT_LIGHTNING_LENGTH_SCALE = 0.6
const IMPACT_LIGHTNING_THICKNESS_SCALE = 0.75
const IMPACT_LIGHTNING_OFFSETS = [
  [-1.1, -1.05],
  [-0.1, -0.9],
  [0.95, -1.08],
  [-0.9, -0.05],
  [0.12, 0.16],
  [1.08, -0.12],
  [-1.02, 1.08],
  [-0.08, 0.92],
  [0.96, 1.12]
] as const
const clamp = (value: number) => Phaser.Math.Clamp(value, 0, 1)
const FUSION_BLUE_SHADOW = 0x112f66
const FUSION_BLUE_MIDTONE = 0x1d63c9
const FUSION_BLUE_HIGHLIGHT = 0x70c9ff
const FUSION_BOLT_BLUE = 0x087dff
const FUSION_BOLT_CORE = 0x9fe5ff
const DOME_SURFACE_RIB_OFFSETS = [-0.92, -0.68, -0.44, 0.44, 0.68, 0.92]

function getImpactLightningSchedule(
  targetX: number,
  targetY: number,
  flip: boolean,
  casterX: number,
  casterY: number
) {
  const strikes: { x: number; y: number; at: number }[] = []
  const [casterScreenX] = transformEntityCoordinates(casterX, casterY, flip)
  for (const [offsetX, offsetY] of IMPACT_LIGHTNING_OFFSETS) {
    const boardX = targetX + offsetX
    const boardY = targetY + offsetY
    if (
      boardX < -0.5 ||
      boardX > BOARD_WIDTH - 0.5 ||
      boardY < -0.5 ||
      boardY > BOARD_HEIGHT - 0.5
    ) {
      continue
    }

    const [x, y] = transformEntityCoordinates(boardX, boardY, flip)
    strikes.push({
      x,
      y: y + CELL_HEIGHT * 0.12,
      at: 0
    })
  }

  strikes.sort(
    (first, second) =>
      Math.abs(second.x - casterScreenX) - Math.abs(first.x - casterScreenX)
  )
  strikes.forEach((strike, index) => {
    strike.at = index * IMPACT_LIGHTNING_INTERVAL
  })

  return strikes
}

// Approximate Zekrom's mouth in its attack frames, relative to each frame center.
const MUZZLE_OFFSETS: Record<Orientation, [number, number]> = {
  [Orientation.DOWN]: [0, -15],
  [Orientation.DOWNRIGHT]: [8, -15],
  [Orientation.RIGHT]: [14, -18],
  [Orientation.UPRIGHT]: [13, -20],
  [Orientation.UP]: [0, -25],
  [Orientation.UPLEFT]: [-13, -20],
  [Orientation.LEFT]: [-14, -18],
  [Orientation.DOWNLEFT]: [-8, -15]
}

type Point = { x: number; y: number }

function drawOrbSwirl(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number,
  scale: number,
  alpha: number
) {
  for (let arm = 0; arm < 2; arm++) {
    const direction = arm === 1 ? -1 : 1
    const rotation = elapsed * 0.012 * direction + arm * Math.PI + 0.4
    const points = Array.from({ length: 9 }, (_, index) => {
      const progress = index / 8
      const angle = rotation + direction * progress * 3.4
      const distance = radius * (0.14 + progress * 0.77) * scale
      const wobble =
        Math.sin(elapsed * 0.045 + arm * 2 + index * 1.1) *
        radius *
        0.055 *
        scale
      return new Phaser.Math.Vector2(
        center.x + Math.cos(angle) * (distance + wobble),
        center.y + Math.sin(angle) * (distance + wobble) * 0.8
      )
    })
    graphics.lineStyle(4.2 * scale, FUSION_BOLT_BLUE, alpha * 0.86)
    graphics.strokePoints(points, false)
    graphics.lineStyle(1.8 * scale, FUSION_BLUE_HIGHLIGHT, alpha * 0.98)
    graphics.strokePoints(points, false)
  }
}

function drawOrbSparks(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number,
  scale: number,
  alpha: number,
  count: number
) {
  for (let spark = 0; spark < count; spark++) {
    const flicker = Math.sin(elapsed * 0.075 + spark * 2.4)
    if (flicker < -0.75) continue

    const angle = elapsed * 0.006 + (spark / count) * Math.PI * 2
    const radial = { x: Math.cos(angle), y: Math.sin(angle) * 0.8 }
    const tangent = { x: -radial.y, y: radial.x }
    const startRadius = radius * 0.82 * scale
    const length =
      ((radius < 25 ? 16 : 11) + (spark % 3) * (radius < 25 ? 5 : 4)) * scale
    const jag = (spark % 2 ? 1 : -1) * 5.5 * scale
    const points = [
      new Phaser.Math.Vector2(
        center.x + radial.x * startRadius,
        center.y + radial.y * startRadius
      ),
      new Phaser.Math.Vector2(
        center.x + radial.x * (startRadius + length * 0.36) + tangent.x * jag,
        center.y + radial.y * (startRadius + length * 0.36) + tangent.y * jag
      ),
      new Phaser.Math.Vector2(
        center.x + radial.x * (startRadius + length * 0.72) - tangent.x * jag,
        center.y + radial.y * (startRadius + length * 0.72) - tangent.y * jag
      ),
      new Phaser.Math.Vector2(
        center.x + radial.x * (startRadius + length),
        center.y + radial.y * (startRadius + length)
      )
    ]
    const sparkAlpha = alpha * (0.78 + Math.max(0, flicker) * 0.22)
    graphics.lineStyle(4 * scale, FUSION_BLUE_SHADOW, sparkAlpha * 0.7)
    graphics.strokePoints(points, false)
    graphics.lineStyle(2.1 * scale, FUSION_BLUE_HIGHLIGHT, sparkAlpha)
    graphics.strokePoints(points, false)
    const split = points[1]
    graphics.lineStyle(1.7 * scale, FUSION_BLUE_MIDTONE, sparkAlpha * 0.9)
    graphics.lineBetween(
      split.x,
      split.y,
      split.x + tangent.x * 7 * scale,
      split.y + tangent.y * 7 * scale
    )
  }
}

function getDomeSurfacePoint(
  center: Point,
  floorY: number,
  radiusX: number,
  height: number,
  angle: number
) {
  return new Phaser.Math.Vector2(
    center.x + Math.cos(angle) * radiusX,
    floorY - Math.sin(angle) * height
  )
}

function getDomeArcPoints(
  center: Point,
  floorY: number,
  radiusX: number,
  height: number,
  progress: number
) {
  return Array.from({ length: 49 }, (_, index) =>
    getDomeSurfacePoint(
      center,
      floorY,
      radiusX,
      height,
      Math.PI - (index / 48) * Math.PI
    )
  ).map(
    (point) =>
      new Phaser.Math.Vector2(
        center.x + (point.x - center.x) * progress,
        floorY - (floorY - point.y) * progress
      )
  )
}

function getDomeSurfaceFilamentPoints(
  center: Point,
  floorY: number,
  radiusX: number,
  height: number,
  domeProgress: number,
  surfaceOffset: number,
  elapsed: number,
  scale: number,
  seed: number,
  segments = 16,
  jaggedness = 4,
  startProgress = 0,
  endProgress = 1
) {
  const scaledRadiusX = radiusX * domeProgress
  const scaledHeight = height * domeProgress

  return Array.from({ length: segments + 1 }, (_, index) => {
    const progress =
      startProgress + (endProgress - startProgress) * (index / segments)
    const angle = (progress * Math.PI) / 2
    const point = new Phaser.Math.Vector2(
      center.x + scaledRadiusX * surfaceOffset * Math.sin(angle),
      floorY - scaledHeight * Math.cos(angle)
    )
    const normalLength = Math.max(
      Math.hypot(
        scaledHeight * Math.sin(angle),
        scaledRadiusX * surfaceOffset * Math.cos(angle)
      ),
      1
    )
    const jag =
      progress === 0 || progress === 1
        ? 0
        : ((index % 2 === 0 ? -1 : 1) * jaggedness +
            Math.sin(elapsed * 0.1 + seed * 1.7 + index * 2.3) *
              jaggedness *
              0.35) *
          scale *
          Math.sin(progress * Math.PI)

    return new Phaser.Math.Vector2(
      point.x - (scaledHeight * Math.sin(angle) * jag) / normalLength,
      point.y +
        (scaledRadiusX * surfaceOffset * Math.cos(angle) * jag) / normalLength
    )
  })
}

function drawDomeSurfaceLightning(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number,
  scale: number,
  floorY: number,
  radiusX: number,
  height: number,
  domeProgress: number
) {
  if (elapsed >= IMPACT_LIGHTNING_DURATION) return

  const boltScale = Math.min(scale, 1.5)
  for (let bolt = 0; bolt < DOME_SURFACE_RIB_OFFSETS.length; bolt++) {
    const boltElapsed = elapsed - (bolt % 3) * 5
    if (boltElapsed <= 0) continue

    const geometryElapsed = Math.min(boltElapsed, IMPACT_LIGHTNING_FADE_START)
    const boltProgress = Phaser.Math.Easing.Cubic.Out(
      clamp(geometryElapsed / DOME_RISE_DURATION)
    )
    const fade =
      clamp(boltElapsed / 4) *
      (1 -
        clamp(
          (boltElapsed - IMPACT_LIGHTNING_FADE_START) /
            (IMPACT_LIGHTNING_DURATION - IMPACT_LIGHTNING_FADE_START)
        ))
    const flicker =
      0.62 + 0.38 * Math.sin(geometryElapsed * 0.16 + bolt * 2.1) ** 2
    const surfaceOffset = DOME_SURFACE_RIB_OFFSETS[bolt]
    const fullPath = getDomeSurfaceFilamentPoints(
      center,
      floorY,
      radiusX,
      height,
      domeProgress,
      surfaceOffset,
      geometryElapsed,
      boltScale,
      bolt
    )
    const visibleSegments = Math.max(
      2,
      Math.ceil((fullPath.length - 1) * boltProgress)
    )
    const points = fullPath.slice(0, visibleSegments + 1)
    const alpha = fade * flicker

    drawElectricFilament(graphics, points, boltScale, alpha, 1)

    if (bolt % 2 === 0 && points.length > 8) {
      const branchProgress = 0.55
      const branchOffset = Phaser.Math.Clamp(
        surfaceOffset + (bolt % 4 === 0 ? 0.22 : -0.22),
        -0.98,
        0.98
      )
      const branchPath = getDomeSurfaceFilamentPoints(
        center,
        floorY,
        radiusX,
        height,
        domeProgress,
        branchOffset,
        geometryElapsed,
        boltScale,
        bolt + 13,
        8,
        2.4,
        branchProgress
      )
      branchPath[0] = points[Math.round((points.length - 1) * branchProgress)]
      const branchDrawProgress = Phaser.Math.Easing.Cubic.Out(
        clamp((geometryElapsed - 12) / DOME_RISE_DURATION)
      )
      const branchPoints = branchPath.slice(
        0,
        Math.max(2, Math.ceil((branchPath.length - 1) * branchDrawProgress) + 1)
      )
      drawElectricFilament(graphics, branchPoints, boltScale, alpha * 0.78, 0.7)
    }
  }
}

function drawElectricFilament(
  graphics: Phaser.GameObjects.Graphics,
  points: Phaser.Math.Vector2[],
  scale: number,
  alpha: number,
  width: number
) {
  graphics.lineStyle(3.8 * scale * width, FUSION_BLUE_SHADOW, alpha * 0.18)
  graphics.strokePoints(points, false)
  graphics.lineStyle(2 * scale * width, FUSION_BOLT_BLUE, alpha * 0.32)
  graphics.strokePoints(points, false)
  graphics.lineStyle(1.5 * scale * width, FUSION_BLUE_HIGHLIGHT, alpha * 0.86)
  graphics.strokePoints(points, false)
  graphics.lineStyle(1.35 * scale * width, 0xffffff, alpha)
  graphics.strokePoints(points, false)
}

function drawImpactDome(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number,
  scale: number
) {
  if (elapsed < 0 || elapsed >= IMPACT_DOME_DURATION) return

  const domeProgress = Phaser.Math.Easing.Cubic.Out(
    clamp(elapsed / DOME_RISE_DURATION)
  )
  const fade =
    1 -
    clamp(
      (elapsed - IMPACT_FADE_START) / (IMPACT_DOME_DURATION - IMPACT_FADE_START)
    )
  const ringProgress = domeProgress
  const ringAlpha = fade * (1 - clamp(elapsed / 340))
  const radiusX = CELL_WIDTH * GROUND_HALO_RADIUS_X_CELLS
  const height = CELL_HEIGHT * 1.35
  const floorY = center.y + CELL_HEIGHT * 0.12
  const groundRadiusX = radiusX * ringProgress
  const groundRadiusY = groundRadiusX * GROUND_EFFECT_HEIGHT_RATIO
  const domeRadiusX = radiusX * DOME_SHELL_SCALE * domeProgress
  const domeHeight = height * DOME_SHELL_SCALE * domeProgress
  const domeAlpha = fade * 0.72
  const groundGlowWidth = radiusX * 1.12 * ringProgress

  graphics.fillStyle(FUSION_BOLT_BLUE, ringAlpha * 0.08)
  graphics.fillEllipse(center.x, floorY, groundRadiusX * 2, groundRadiusY * 2)
  graphics.lineStyle(9 * scale, FUSION_BOLT_BLUE, ringAlpha * 0.24)
  graphics.strokeEllipse(center.x, floorY, groundRadiusX * 2, groundRadiusY * 2)
  graphics.lineStyle(2.2 * scale, FUSION_BLUE_HIGHLIGHT, ringAlpha * 0.9)
  graphics.strokeEllipse(center.x, floorY, groundRadiusX * 2, groundRadiusY * 2)

  const arc = getDomeArcPoints(center, floorY, domeRadiusX, domeHeight, 1)
  const baseRadiusY = domeRadiusX * GROUND_EFFECT_HEIGHT_RATIO
  const baseArc = Array.from({ length: 25 }, (_, index) => {
    const angle = (Math.PI * index) / 24
    return new Phaser.Math.Vector2(
      center.x + Math.cos(angle) * domeRadiusX,
      floorY + Math.sin(angle) * baseRadiusY
    )
  })
  const shell = [...arc, ...baseArc]
  graphics.fillStyle(FUSION_BOLT_BLUE, domeAlpha * 0.2)
  graphics.fillPoints(shell, true)
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, domeAlpha * 0.08)
  graphics.fillPoints(shell, true)
  graphics.lineStyle(2.2 * scale, FUSION_BLUE_HIGHLIGHT, domeAlpha * 0.34)
  graphics.strokePoints(baseArc, false)
  graphics.lineStyle(8 * scale, FUSION_BOLT_BLUE, domeAlpha * 0.22)
  graphics.strokePoints(arc, false)
  graphics.lineStyle(3.2 * scale, FUSION_BLUE_HIGHLIGHT, domeAlpha * 0.8)
  graphics.strokePoints(arc, false)
  graphics.lineStyle(1.3 * scale, 0xeaffff, domeAlpha * 0.88)
  graphics.strokePoints(arc, false)

  graphics.lineStyle(2.4 * scale, FUSION_BLUE_HIGHLIGHT, ringAlpha * 0.94)
  graphics.strokeEllipse(center.x, floorY, groundRadiusX * 2, groundRadiusY * 2)

  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, ringAlpha * 0.18)
  graphics.fillEllipse(
    center.x,
    floorY,
    Math.max(0, groundGlowWidth),
    Math.max(0, groundGlowWidth * GROUND_EFFECT_HEIGHT_RATIO)
  )
  graphics.fillStyle(FUSION_BOLT_CORE, ringAlpha * 0.86)
  graphics.fillEllipse(
    center.x,
    floorY - 2 * scale,
    48 * scale,
    48 * scale * GROUND_EFFECT_HEIGHT_RATIO
  )

  drawDomeSurfaceLightning(
    graphics,
    center,
    elapsed,
    scale,
    floorY,
    radiusX * DOME_SHELL_SCALE,
    height * DOME_SHELL_SCALE,
    domeProgress
  )
}

function getOrbPoints(center: Point, radiusX: number, radiusY: number) {
  return Array.from({ length: 64 }, (_, index) => {
    const angle = (index / 64) * Math.PI * 2
    return new Phaser.Math.Vector2(
      center.x + Math.cos(angle) * radiusX,
      center.y + Math.sin(angle) * radiusY
    )
  })
}

function getEnergyBallPoints(
  center: Point,
  radiusX: number,
  radiusY: number,
  elapsed: number,
  seed: number
) {
  return Array.from({ length: 48 }, (_, index) => {
    const angle = (index / 48) * Math.PI * 2
    const phase = elapsed * 0.026 + seed
    const turbulence =
      1 +
      Math.sin(angle * 3 + phase) * 0.075 +
      Math.sin(angle * 7 - phase * 1.6) * 0.05 +
      Math.sin(angle * 13 + phase * 0.72) * 0.025
    return new Phaser.Math.Vector2(
      center.x + Math.cos(angle) * radiusX * turbulence,
      center.y + Math.sin(angle) * radiusY * turbulence
    )
  })
}

function drawEnergyBallBody(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number,
  scale: number,
  alpha: number
) {
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.1)
  graphics.fillCircle(center.x, center.y, radius * 1.22 * scale)

  const silhouette = getEnergyBallPoints(
    center,
    radius * scale,
    radius * 0.92 * scale,
    elapsed,
    0
  )
  graphics.fillStyle(FUSION_BLUE_SHADOW, alpha * 0.66)
  graphics.fillPoints(silhouette, true)

  const innerCenter = {
    x: center.x - radius * 0.035 * scale,
    y: center.y + radius * 0.045 * scale
  }
  const energyMass = getEnergyBallPoints(
    innerCenter,
    radius * 0.84 * scale,
    radius * 0.77 * scale,
    elapsed,
    1.7
  )
  graphics.fillStyle(FUSION_BOLT_BLUE, alpha * 0.66)
  graphics.fillPoints(energyMass, true)

  const turbulentCore = getEnergyBallPoints(
    {
      x: center.x - radius * 0.12 * scale,
      y: center.y - radius * 0.1 * scale
    },
    radius * 0.59 * scale,
    radius * 0.52 * scale,
    elapsed,
    3.1
  )
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.34)
  graphics.fillPoints(turbulentCore, true)

  for (let strand = 0; strand < 4; strand++) {
    const direction = strand % 2 === 0 ? 1 : -1
    const rotation = elapsed * 0.008 * direction + strand * Math.PI * 0.5
    const points = Array.from({ length: 9 }, (_, index) => {
      const progress = index / 8
      const angle =
        rotation +
        direction * progress * 2.7 +
        Math.sin(elapsed * 0.04 + strand + progress * 4) * 0.12
      const distance = radius * (0.12 + progress * 0.66) * scale
      return new Phaser.Math.Vector2(
        center.x + Math.cos(angle) * distance,
        center.y + Math.sin(angle) * distance * 0.82
      )
    })
    graphics.lineStyle(3.2 * scale, FUSION_BOLT_BLUE, alpha * 0.72)
    graphics.strokePoints(points, false)
    graphics.lineStyle(1.05 * scale, FUSION_BLUE_HIGHLIGHT, alpha * 0.92)
    graphics.strokePoints(points, false)
  }
}

function drawEnergyBallCore(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number,
  scale: number,
  alpha: number
) {
  const pulse = 1 + Math.sin(elapsed * 0.06) * 0.1
  const coreCenter = {
    x: center.x - radius * (0.13 + Math.sin(elapsed * 0.035) * 0.018) * scale,
    y: center.y + radius * (0.07 + Math.cos(elapsed * 0.03) * 0.018) * scale
  }
  graphics.fillStyle(FUSION_BOLT_BLUE, alpha * 0.4)
  graphics.fillCircle(coreCenter.x, coreCenter.y, radius * 0.52 * scale * pulse)
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.66)
  graphics.fillCircle(coreCenter.x, coreCenter.y, radius * 0.34 * scale * pulse)

  const core = getEnergyBallPoints(
    coreCenter,
    radius * 0.24 * scale * pulse,
    radius * 0.2 * scale * pulse,
    elapsed,
    4.4
  )
  graphics.fillStyle(FUSION_BOLT_CORE, alpha * 0.96)
  graphics.fillPoints(core, true)
  graphics.fillStyle(0xeaffff, alpha * 0.98)
  graphics.fillCircle(
    coreCenter.x,
    coreCenter.y,
    radius * 0.075 * scale * pulse
  )
}

function drawEnergySphere(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  scale: number,
  alpha: number
) {
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.14)
  graphics.fillCircle(center.x, center.y, radius * 1.12 * scale)

  const silhouette = getOrbPoints(center, radius * scale, radius * 0.96 * scale)
  graphics.fillStyle(FUSION_BLUE_SHADOW, alpha * 0.78)
  graphics.fillPoints(silhouette, true)
  graphics.lineStyle(2.4 * scale, FUSION_BLUE_HIGHLIGHT, alpha * 0.92)
  graphics.strokePoints(silhouette, true)

  const midtone = getOrbPoints(
    {
      x: center.x - radius * 0.025 * scale,
      y: center.y - radius * 0.025 * scale
    },
    radius * 0.88 * scale,
    radius * 0.85 * scale
  )
  graphics.fillStyle(FUSION_BLUE_MIDTONE, alpha * 0.68)
  graphics.fillPoints(midtone, true)

  const highlight = getOrbPoints(
    {
      x: center.x - radius * 0.14 * scale,
      y: center.y - radius * 0.12 * scale
    },
    radius * 0.64 * scale,
    radius * 0.62 * scale
  )
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.4)
  graphics.fillPoints(highlight, true)
}

function drawOrbitalRings(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number,
  scale: number,
  alpha: number
) {
  const rings = [
    {
      tilt: 0.34,
      rotation: -0.22 + elapsed * 0.004,
      width: 2.8,
      opacity: 0.78
    },
    { tilt: 0.76, rotation: 0.82 - elapsed * 0.003, width: 1.7, opacity: 0.54 }
  ]

  for (const ring of rings) {
    const points = Array.from({ length: 65 }, (_, index) => {
      const angle = (index / 64) * Math.PI * 2
      const x = Math.cos(angle) * radius * 0.94 * scale
      const y = Math.sin(angle) * radius * ring.tilt * scale
      return new Phaser.Math.Vector2(
        center.x + x * Math.cos(ring.rotation) - y * Math.sin(ring.rotation),
        center.y + x * Math.sin(ring.rotation) + y * Math.cos(ring.rotation)
      )
    })
    graphics.lineStyle(
      (ring.width + 2.4) * scale,
      FUSION_BOLT_BLUE,
      alpha * ring.opacity * 0.28
    )
    graphics.strokePoints(points, true)
    graphics.lineStyle(
      ring.width * scale,
      FUSION_BLUE_HIGHLIGHT,
      alpha * ring.opacity
    )
    graphics.strokePoints(points, true)
  }
}

function drawSphereCore(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number,
  scale: number,
  alpha: number
) {
  const core = {
    x: center.x - radius * 0.14 * scale,
    y: center.y + radius * 0.08 * scale
  }
  const pulse = 1 + Math.sin(elapsed * 0.06) * 0.08

  graphics.fillStyle(FUSION_BOLT_BLUE, alpha * 0.5)
  graphics.fillCircle(core.x, core.y, radius * 0.48 * scale * pulse)
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.72)
  graphics.fillCircle(core.x, core.y, radius * 0.3 * scale * pulse)
  graphics.fillStyle(FUSION_BOLT_CORE, alpha * 0.96)
  graphics.fillCircle(core.x, core.y, radius * 0.17 * scale * pulse)
  graphics.fillStyle(0xeaffff, alpha * 0.98)
  graphics.fillCircle(core.x, core.y, radius * 0.065 * scale * pulse)
}

function drawTravelCore(
  graphics: Phaser.GameObjects.Graphics,
  position: Point,
  direction: Point,
  progress: number,
  elapsed: number,
  scale: number
) {
  const trailLength = Math.min(42 * scale, progress * 42 * scale)
  const perpendicular = { x: -direction.y, y: direction.x }
  const points = Array.from({ length: 5 }, (_, index) => {
    const fraction = index / 4
    const jitter =
      index === 4 ? 0 : Math.sin(elapsed * 0.045 + index * 2.4) * 3.2 * scale
    return new Phaser.Math.Vector2(
      position.x -
        direction.x * trailLength * (1 - fraction) +
        perpendicular.x * jitter,
      position.y -
        direction.y * trailLength * (1 - fraction) +
        perpendicular.y * jitter
    )
  })

  graphics.lineStyle(6 * scale, FUSION_BLUE_SHADOW, 0.38)
  graphics.strokePoints(points, false)
  graphics.lineStyle(2 * scale, FUSION_BLUE_MIDTONE, 0.96)
  graphics.strokePoints(points, false)
  graphics.lineStyle(0.9 * scale, FUSION_BLUE_HIGHLIGHT, 0.9)
  graphics.strokePoints(points, false)

  drawEnergySphere(graphics, position, 19, scale, 0.98)
  drawOrbitalRings(graphics, position, 19, elapsed, scale, 0.98)
  drawOrbSwirl(graphics, position, 15, elapsed, scale, 0.96)
  drawSphereCore(graphics, position, 19, elapsed, scale, 0.98)
  drawOrbSparks(graphics, position, 19, elapsed, scale, 0.98, 5)
}

export const fusionBoltAnimation: AbilityAnimation = (args) => {
  const {
    scene,
    positionX,
    positionY,
    targetX,
    targetY,
    orientation,
    pokemonsOnBoard,
    flip,
    delay,
    ap
  } = args
  if (!isBoardCell(positionX, positionY) || !isBoardCell(targetX, targetY)) {
    return
  }

  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const [endX, endY] = transformEntityCoordinates(targetX, targetY, flip)
  const impact = { x: endX, y: endY }
  const visualOrientation = flip ? OrientationFlip[orientation] : orientation
  const muzzleOffset = MUZZLE_OFFSETS[visualOrientation]
  const casterSprite = pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.positionX === positionX && pokemon.positionY === positionY
  )
  const casterImage = casterSprite?.sprite
  const hasCasterImage =
    casterImage?.active && casterImage.texture.key !== "loading_pokeball"
  const casterTransform = hasCasterImage
    ? casterImage.getWorldTransformMatrix()
    : undefined
  const start = casterTransform
    ? casterTransform.transformPoint(muzzleOffset[0], muzzleOffset[1])
    : { x: cellX, y: cellY - 20 }
  const distance = Math.hypot(endX - start.x, endY - start.y)
  const arcHeight = Phaser.Math.Clamp(distance * 0.16, 24, 64)
  const curve = {
    start,
    control: {
      x: (start.x + endX) / 2,
      y: (start.y + endY) / 2 - arcHeight * 2
    },
    end: impact
  }
  const scale = Math.min(1 + ap / 200, 4)
  const impactScale = Math.min(scale, 1.5)
  const impactStrikes = getImpactLightningSchedule(
    targetX,
    targetY,
    flip,
    positionX,
    positionY
  )
  const impactLightningSprites: Phaser.GameObjects.Sprite[] = []
  const owner = scene.add.container(0, 0).setDepth(DEPTH.PROJECTILE)
  const graphics = scene.add.graphics()
  owner.add(graphics)
  scene.abilitiesVfxGroup?.add(owner)
  addCasterHalo(args, cellX, cellY, CASTER_AURA_DURATION)
  let nextImpactStrike = 0

  const draw = (elapsed: number) => {
    if (!owner.active || !graphics.active) return
    graphics.clear()

    if (elapsed < TRAVEL_DURATION) {
      const progress = clamp(elapsed / TRAVEL_DURATION)
      const position = getQuadraticBezierPoint(curve, progress)
      const tangentStart = getQuadraticBezierPoint(
        curve,
        Math.max(0, progress - 0.025)
      )
      const tangentEnd = getQuadraticBezierPoint(
        curve,
        Math.min(1, progress + 0.025)
      )
      const tangentLength = Math.hypot(
        tangentEnd.x - tangentStart.x,
        tangentEnd.y - tangentStart.y
      )
      const direction =
        tangentLength > 0
          ? {
              x: (tangentEnd.x - tangentStart.x) / tangentLength,
              y: (tangentEnd.y - tangentStart.y) / tangentLength
            }
          : { x: 0, y: -1 }
      drawTravelCore(graphics, position, direction, progress, elapsed, scale)
      return
    }

    const impactElapsed = elapsed - TRAVEL_DURATION
    const domeProgress = Phaser.Math.Easing.Cubic.Out(
      clamp(impactElapsed / DOME_RISE_DURATION)
    )
    for (const sprite of impactLightningSprites) {
      if (sprite.active) {
        sprite.setScale(
          IMPACT_LIGHTNING_LENGTH_SCALE * domeProgress,
          IMPACT_LIGHTNING_THICKNESS_SCALE
        )
      }
    }

    while (
      nextImpactStrike < impactStrikes.length &&
      impactElapsed >= impactStrikes[nextImpactStrike].at
    ) {
      const strike = impactStrikes[nextImpactStrike]
      const sprite = addAbilitySprite(
        scene,
        Ability.FUSION_BOLT,
        ap,
        [strike.x, strike.y],
        {
          origin: [1, 0.5],
          scale: [
            IMPACT_LIGHTNING_LENGTH_SCALE * domeProgress,
            IMPACT_LIGHTNING_THICKNESS_SCALE
          ],
          apScaling: false,
          tint: 0x55eaff,
          tintMode: Phaser.TintModes.SCREEN,
          rotation: Math.PI / 2,
          depth: DEPTH.ABILITY,
          animOptions: { duration: IMPACT_LIGHTNING_ANIMATION_DURATION }
        }
      )
      if (sprite) impactLightningSprites.push(sprite)
      nextImpactStrike++
    }

    drawImpactDome(graphics, impact, impactElapsed, impactScale)
  }

  draw(0)
  const tween = scene.tweens.addCounter({
    from: 0,
    to: TRAVEL_DURATION + IMPACT_DOME_DURATION,
    duration: TRAVEL_DURATION + IMPACT_DOME_DURATION,
    delay: Math.max(0, delay ?? 0),
    onUpdate: (counter) => draw(counter.getValue() ?? 0),
    onComplete: () => owner.destroy()
  })
  owner.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}
