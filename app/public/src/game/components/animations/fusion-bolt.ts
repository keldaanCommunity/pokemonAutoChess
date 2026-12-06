import Phaser from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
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
const IMPACT_EFFECT_DURATION = IMPACT_DOME_DURATION
const IMPACT_DOME_GROW_DURATION = 175
const IMPACT_DOME_FADE_START = 470
const IMPACT_DOME_SCALE = 0.94
const IMPACT_SPARK_COUNT = 12
const IMPACT_SPARK_BURST_START = 100
const IMPACT_SPARK_STAGGER = 8
const IMPACT_SPARK_ORBIT_DURATION = 220
const IMPACT_SPARK_ORBIT_DISTANCE = 0.35
const IMPACT_SPARK_FRAME_DURATION = 170
const IMPACT_SPARK_FRAME_COUNT = 12
const IMPACT_SPARK_CORE_SCALE = 0.58
const IMPACT_DOME_BOLT_APPEAR_DURATION = 70
const IMPACT_DOME_BOLT_SCALE = 0.62
const IMPACT_DOME_BOLT_CORE_SCALE = 0.48
const IMPACT_DOME_BOLT_FOOTPRINT_RADIUS = 0.72
const IMPACT_DOME_BOLT_FRAME = "FUSION_BOLT/003.png"
const IMPACT_DOME_BOLT_DIRECTIONS = [
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 }
] as const
const IMPACT_SPARK_SURFACE_RADII = [
  0.56, 0.82, 0.65, 0.89, 0.59, 0.78, 0.69, 0.86, 0.62, 0.84, 0.72, 0.91
]
const IMPACT_MAIN_BOLT_DURATION = 240
const IMPACT_MAIN_BOLT_FADE_START = 125
const IMPACT_MAIN_BOLT_GROW_DURATION = 80
const IMPACT_MAIN_BOLT_FRAME_DURATION = 34
const IMPACT_MAIN_BOLT_FRAME_COUNT = 7
const IMPACT_MAIN_BOLT_SCALE = 0.82
const IMPACT_MAIN_BOLT_CORE_SCALE = 0.48
const clamp = (value: number) => Phaser.Math.Clamp(value, 0, 1)
const FUSION_BLUE_SHADOW = 0x0052d6
const FUSION_BLUE = 0x0063de
const FUSION_BLUE_HIGHLIGHT = 0x0094ef
const FUSION_BLUE_CORE = 0x00a5ef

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
    graphics.lineStyle(4.2 * scale, FUSION_BLUE, alpha * 0.86)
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
    graphics.lineStyle(1.7 * scale, FUSION_BLUE, sparkAlpha * 0.9)
    graphics.lineBetween(
      split.x,
      split.y,
      split.x + tangent.x * 7 * scale,
      split.y + tangent.y * 7 * scale
    )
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
  graphics.lineStyle(2 * scale * width, FUSION_BLUE, alpha * 0.32)
  graphics.strokePoints(points, false)
  graphics.lineStyle(1.5 * scale * width, FUSION_BLUE_HIGHLIGHT, alpha * 0.86)
  graphics.strokePoints(points, false)
  graphics.lineStyle(1.35 * scale * width, FUSION_BLUE_HIGHLIGHT, alpha)
  graphics.strokePoints(points, false)
}

type ImpactSpark = {
  angle: number
  radius: number
  delay: number
  scale: number
}

type AnimatedImpactSpark = {
  blueSprite: Phaser.GameObjects.Sprite
  coreSprite: Phaser.GameObjects.Sprite
  spark: ImpactSpark
}

type ImpactDomeBolt = {
  position: Point
  rotation: number
}

type AnimatedImpactDomeBolt = {
  blueSprite: Phaser.GameObjects.Sprite
  coreSprite: Phaser.GameObjects.Sprite
  bolt: ImpactDomeBolt
}

function drawImpactFootprint(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number,
  scale: number
) {
  if (elapsed < 0 || elapsed >= IMPACT_DOME_DURATION) return
  const growth = Phaser.Math.Easing.Cubic.Out(
    clamp(elapsed / IMPACT_DOME_GROW_DURATION)
  )
  const fade =
    1 -
    clamp(
      (elapsed - IMPACT_DOME_FADE_START) /
        (IMPACT_DOME_DURATION - IMPACT_DOME_FADE_START)
    )
  const pulse = 1 + Math.sin(elapsed * 0.045) * 0.025
  const radiusX = CELL_WIDTH * 1.5 * IMPACT_DOME_SCALE * scale * growth * pulse
  const radiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO

  graphics.fillStyle(FUSION_BLUE, fade * 0.12)
  graphics.fillEllipse(center.x, center.y, radiusX * 1.9, radiusY * 1.9)
}

function drawImpactDome(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number,
  scale: number
) {
  if (elapsed < 0 || elapsed >= IMPACT_DOME_DURATION) return
  const fade =
    1 -
    clamp(
      (elapsed - IMPACT_DOME_FADE_START) /
        (IMPACT_DOME_DURATION - IMPACT_DOME_FADE_START)
    )
  const strokeScale = Math.min(scale, 1.5)
  const baseRadiusX = CELL_WIDTH * 1.5 * IMPACT_DOME_SCALE * scale
  const domeGrowth = Phaser.Math.Easing.Cubic.Out(
    clamp(elapsed / IMPACT_DOME_GROW_DURATION)
  )

  if (domeGrowth > 0) {
    const domeRadiusX = baseRadiusX * domeGrowth
    const domeRadiusY = domeRadiusX * GROUND_EFFECT_HEIGHT_RATIO
    const domeHeight = domeRadiusX * 0.78
    const topOutline = Array.from({ length: 33 }, (_, index) => {
      const progress = index / 32
      const angle = progress * Math.PI
      return new Phaser.Math.Vector2(
        center.x - Math.cos(angle) * domeRadiusX,
        center.y - Math.sin(angle) * domeHeight
      )
    })
    const domeSurface = [
      ...topOutline,
      ...Array.from({ length: 33 }, (_, index) => {
        const angle = (index / 32) * Math.PI
        return new Phaser.Math.Vector2(
          center.x + Math.cos(angle) * domeRadiusX,
          center.y + Math.sin(angle) * domeRadiusY
        )
      })
    ]

    graphics.fillStyle(FUSION_BLUE, fade * 0.15)
    graphics.fillPoints(domeSurface, true)
    drawElectricFilament(graphics, topOutline, strokeScale, fade * 0.82, 1)
    graphics.lineStyle(5 * strokeScale, FUSION_BLUE, fade * 0.16)
    graphics.strokeEllipse(
      center.x,
      center.y,
      domeRadiusX * 1.92,
      domeRadiusY * 1.92
    )
    graphics.lineStyle(2 * strokeScale, FUSION_BLUE_HIGHLIGHT, fade * 0.3)
    graphics.strokeEllipse(
      center.x,
      center.y,
      domeRadiusX * 1.92,
      domeRadiusY * 1.92
    )
  }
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
  graphics.fillStyle(FUSION_BLUE, alpha * 0.66)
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
    graphics.lineStyle(3.2 * scale, FUSION_BLUE, alpha * 0.72)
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
  graphics.fillStyle(FUSION_BLUE, alpha * 0.4)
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
  graphics.fillStyle(FUSION_BLUE_CORE, alpha * 0.96)
  graphics.fillPoints(core, true)
  graphics.fillStyle(0xffffff, alpha * 0.98)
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
  graphics.fillStyle(FUSION_BLUE, alpha * 0.68)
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
      FUSION_BLUE_SHADOW,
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

  graphics.fillStyle(FUSION_BLUE, alpha * 0.5)
  graphics.fillCircle(core.x, core.y, radius * 0.48 * scale * pulse)
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.72)
  graphics.fillCircle(core.x, core.y, radius * 0.3 * scale * pulse)
  graphics.fillStyle(FUSION_BLUE_CORE, alpha * 0.96)
  graphics.fillCircle(core.x, core.y, radius * 0.17 * scale * pulse)
  graphics.fillStyle(0xffffff, alpha * 0.98)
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
  graphics.lineStyle(2 * scale, FUSION_BLUE, 0.96)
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
  const impactPoint = { x: endX, y: endY + CELL_HEIGHT * 0.12 }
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
  const impactSparks: ImpactSpark[] = Array.from(
    { length: IMPACT_SPARK_COUNT },
    (_, index) => {
      return {
        angle:
          (index / IMPACT_SPARK_COUNT) * Math.PI * 2 +
          (index % 2 === 0 ? -0.07 : 0.08),
        radius: IMPACT_SPARK_SURFACE_RADII[index],
        delay: index * IMPACT_SPARK_STAGGER,
        scale: 0.82 + (index % 3) * 0.06
      }
    }
  )
  const impactDomeBolts: ImpactDomeBolt[] = []
  for (const direction of IMPACT_DOME_BOLT_DIRECTIONS) {
    const adjacentX = targetX + direction.x
    const adjacentY = targetY + direction.y
    if (!isBoardCell(adjacentX, adjacentY)) continue
    const [screenX, screenY] = transformEntityCoordinates(
      adjacentX,
      adjacentY,
      flip
    )
    const adjacent = { x: screenX, y: screenY + CELL_HEIGHT * 0.12 }
    const angle = Math.atan2(
      adjacent.y - impactPoint.y,
      adjacent.x - impactPoint.x
    )
    const radiusX =
      CELL_WIDTH *
      1.5 *
      IMPACT_DOME_SCALE *
      impactScale *
      IMPACT_DOME_BOLT_FOOTPRINT_RADIUS
    const radiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO
    impactDomeBolts.push({
      position: {
        x: impactPoint.x + Math.cos(angle) * radiusX,
        y: impactPoint.y + Math.sin(angle) * radiusY
      },
      rotation: Math.atan2(Math.sin(angle) * radiusY, Math.cos(angle) * radiusX)
    })
  }
  const owner = scene.add.container(0, 0).setDepth(DEPTH.PROJECTILE)
  const graphics = scene.add.graphics()
  owner.add(graphics)
  const impactGroundGraphics = scene.add
    .graphics()
    .setDepth(DEPTH.ABILITY_GROUND_LEVEL)
  const impactGraphics = scene.add.graphics().setDepth(DEPTH.ABILITY)
  scene.abilitiesVfxGroup?.add(owner)
  addCasterHalo(args, cellX, cellY, CASTER_AURA_DURATION, FUSION_BLUE)
  const impactDomeBoltSprites: AnimatedImpactDomeBolt[] = []
  const impactSparkSprites: AnimatedImpactSpark[] = []
  let impactMainBolt: Phaser.GameObjects.Sprite | null = null
  let impactMainBoltCore: Phaser.GameObjects.Sprite | null = null
  let impactObjectsStarted = false

  const draw = (elapsed: number) => {
    if (
      !owner.active ||
      !graphics.active ||
      !impactGroundGraphics.active ||
      !impactGraphics.active
    ) {
      return
    }
    graphics.clear()
    impactGroundGraphics.clear()
    impactGraphics.clear()

    if (elapsed < TRAVEL_DURATION) {
      if (impactMainBolt?.active) impactMainBolt.setAlpha(0)
      if (impactMainBoltCore?.active) impactMainBoltCore.setAlpha(0)
      for (const { blueSprite, coreSprite } of impactDomeBoltSprites) {
        if (blueSprite.active) blueSprite.setAlpha(0)
        if (coreSprite.active) coreSprite.setAlpha(0)
      }
      for (const { blueSprite, coreSprite } of impactSparkSprites) {
        if (blueSprite.active) blueSprite.setAlpha(0)
        if (coreSprite.active) coreSprite.setAlpha(0)
      }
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
    if (!impactObjectsStarted) {
      impactObjectsStarted = true
      for (const bolt of impactDomeBolts) {
        const boltScale = IMPACT_DOME_BOLT_SCALE * impactScale
        const blueSprite = addAbilitySprite(
          scene,
          "FUSION_BOLT",
          ap,
          [bolt.position.x, bolt.position.y],
          {
            origin: [0.5, 0.5],
            scale: [boltScale, boltScale],
            apScaling: false,
            tint: FUSION_BLUE,
            tintMode: Phaser.TintModes.FILL,
            depth: DEPTH.ABILITY,
            destroyOnComplete: false
          }
        )
        const whiteCore = addAbilitySprite(
          scene,
          "FUSION_BOLT",
          ap,
          [bolt.position.x, bolt.position.y],
          {
            origin: [0.5, 0.5],
            scale: [
              boltScale * IMPACT_DOME_BOLT_CORE_SCALE,
              boltScale * IMPACT_DOME_BOLT_CORE_SCALE
            ],
            apScaling: false,
            tint: 0xffffff,
            tintMode: Phaser.TintModes.FILL,
            depth: DEPTH.ABILITY,
            destroyOnComplete: false
          }
        )
        if (!blueSprite || !whiteCore) {
          blueSprite?.destroy()
          whiteCore?.destroy()
          continue
        }
        blueSprite.anims.stop()
        blueSprite.setFrame(IMPACT_DOME_BOLT_FRAME)
        blueSprite.setRotation(bolt.rotation)
        blueSprite.setAlpha(0)
        whiteCore.anims.stop()
        whiteCore.setFrame(IMPACT_DOME_BOLT_FRAME)
        whiteCore.setRotation(bolt.rotation)
        whiteCore.setAlpha(0)
        impactDomeBoltSprites.push({
          blueSprite,
          coreSprite: whiteCore,
          bolt
        })
      }
      for (const spark of impactSparks) {
        const blueSprite = addAbilitySprite(
          scene,
          "ELECTRIC_SPARK",
          ap,
          [impactPoint.x, impactPoint.y],
          {
            origin: [0.5, 0.5],
            scale: [spark.scale, spark.scale],
            apScaling: false,
            tint: FUSION_BLUE,
            tintMode: Phaser.TintModes.FILL,
            depth: DEPTH.ABILITY,
            destroyOnComplete: false
          }
        )
        const whiteCore = addAbilitySprite(
          scene,
          "ELECTRIC_SPARK",
          ap,
          [impactPoint.x, impactPoint.y],
          {
            origin: [0.5, 0.5],
            scale: [
              spark.scale * IMPACT_SPARK_CORE_SCALE,
              spark.scale * IMPACT_SPARK_CORE_SCALE
            ],
            apScaling: false,
            tint: 0xffffff,
            tintMode: Phaser.TintModes.FILL,
            depth: DEPTH.ABILITY,
            destroyOnComplete: false
          }
        )
        if (!blueSprite || !whiteCore) {
          blueSprite?.destroy()
          whiteCore?.destroy()
          continue
        }
        blueSprite.anims.stop()
        blueSprite.setAlpha(0)
        whiteCore.anims.stop()
        whiteCore.setAlpha(0)
        impactSparkSprites.push({ blueSprite, coreSprite: whiteCore, spark })
      }
      impactMainBolt = addAbilitySprite(
        scene,
        "FUSION_BOLT",
        ap,
        [impactPoint.x, impactPoint.y],
        {
          origin: [0.5, 0.5],
          scale: [IMPACT_MAIN_BOLT_SCALE, IMPACT_MAIN_BOLT_SCALE],
          apScaling: false,
          tint: FUSION_BLUE,
          tintMode: Phaser.TintModes.FILL,
          rotation: Math.PI / 2,
          depth: DEPTH.ABILITY,
          destroyOnComplete: false
        }
      )
      if (impactMainBolt) {
        impactMainBolt.anims.stop()
        impactMainBolt.setAlpha(0)
        impactMainBoltCore = addAbilitySprite(
          scene,
          "FUSION_BOLT",
          ap,
          [impactPoint.x, impactPoint.y],
          {
            origin: [0.5, 0.5],
            scale: [IMPACT_MAIN_BOLT_CORE_SCALE, IMPACT_MAIN_BOLT_CORE_SCALE],
            apScaling: false,
            tint: 0xffffff,
            tintMode: Phaser.TintModes.FILL,
            rotation: Math.PI / 2,
            depth: DEPTH.ABILITY,
            destroyOnComplete: false
          }
        )
        impactMainBoltCore?.anims.stop()
        impactMainBoltCore?.setAlpha(0)
      }
    }

    if (impactMainBolt?.active) {
      if (impactElapsed >= IMPACT_MAIN_BOLT_DURATION) {
        impactMainBolt.setAlpha(0)
        impactMainBoltCore?.setAlpha(0)
      } else {
        const boltGrowth = Phaser.Math.Easing.Cubic.Out(
          clamp(impactElapsed / IMPACT_MAIN_BOLT_GROW_DURATION)
        )
        const boltScale = IMPACT_MAIN_BOLT_SCALE * boltGrowth
        const frameIndex =
          Math.floor(impactElapsed / IMPACT_MAIN_BOLT_FRAME_DURATION) %
          IMPACT_MAIN_BOLT_FRAME_COUNT
        impactMainBolt.setFrame(
          `FUSION_BOLT/${frameIndex.toString().padStart(3, "0")}.png`
        )
        impactMainBolt.setScale(boltScale)
        const boltY = impactPoint.y - (impactMainBolt.width * boltScale) / 2
        impactMainBolt.setPosition(impactPoint.x, boltY)
        const boltAlpha =
          1 -
          clamp(
            (impactElapsed - IMPACT_MAIN_BOLT_FADE_START) /
              (IMPACT_MAIN_BOLT_DURATION - IMPACT_MAIN_BOLT_FADE_START)
          )
        impactMainBolt.setAlpha(boltAlpha)
        if (impactMainBoltCore?.active) {
          impactMainBoltCore.setFrame(
            `FUSION_BOLT/${frameIndex.toString().padStart(3, "0")}.png`
          )
          impactMainBoltCore.setScale(boltScale * IMPACT_MAIN_BOLT_CORE_SCALE)
          impactMainBoltCore.setPosition(impactPoint.x, boltY)
          impactMainBoltCore.setAlpha(boltAlpha)
        }
      }
    }

    for (const { blueSprite, coreSprite, bolt } of impactDomeBoltSprites) {
      if (!blueSprite.active || !coreSprite.active) continue
      const boltElapsed = impactElapsed
      const appearAlpha = Phaser.Math.Easing.Cubic.Out(
        clamp(boltElapsed / IMPACT_DOME_BOLT_APPEAR_DURATION)
      )
      const domeFade =
        1 -
        clamp(
          (impactElapsed - IMPACT_DOME_FADE_START) /
            (IMPACT_DOME_DURATION - IMPACT_DOME_FADE_START)
        )
      const alpha = appearAlpha * domeFade
      blueSprite.setAlpha(alpha)
      coreSprite.setAlpha(alpha)
    }

    for (const [index, animatedSpark] of impactSparkSprites.entries()) {
      const { blueSprite, coreSprite, spark } = animatedSpark
      if (!blueSprite.active || !coreSprite.active) continue
      const sparkElapsed =
        impactElapsed - IMPACT_SPARK_BURST_START - spark.delay
      const sparkDuration =
        IMPACT_DOME_DURATION - IMPACT_SPARK_BURST_START - spark.delay
      if (sparkElapsed < 0) {
        blueSprite.setAlpha(0)
        coreSprite.setAlpha(0)
        continue
      }
      if (sparkElapsed >= sparkDuration) {
        blueSprite.setAlpha(0)
        coreSprite.setAlpha(0)
        continue
      }
      const shellGrowth = Phaser.Math.Easing.Cubic.Out(
        clamp(impactElapsed / IMPACT_DOME_GROW_DURATION)
      )
      const domeRadiusX =
        CELL_WIDTH * 1.5 * IMPACT_DOME_SCALE * impactScale * shellGrowth
      const domeRadiusY = domeRadiusX * GROUND_EFFECT_HEIGHT_RATIO
      const domeHeight = domeRadiusX * 0.78
      const angle =
        spark.angle +
        (index % 2 === 0 ? 1 : -1) *
          (sparkElapsed / IMPACT_SPARK_ORBIT_DURATION) *
          IMPACT_SPARK_ORBIT_DISTANCE
      const surfaceHeight =
        domeHeight * Math.sqrt(1 - spark.radius * spark.radius)
      const position = {
        x: impactPoint.x + Math.cos(angle) * domeRadiusX * spark.radius,
        y:
          impactPoint.y +
          Math.sin(angle) * domeRadiusY * spark.radius -
          surfaceHeight
      }
      const rotation = Math.atan2(
        Math.cos(angle) * domeRadiusY,
        -Math.sin(angle) * domeRadiusX
      )
      blueSprite.setPosition(position.x, position.y)
      blueSprite.setRotation(rotation)
      coreSprite.setPosition(position.x, position.y)
      coreSprite.setRotation(rotation)
      const frameIndex = Math.floor(
        ((sparkElapsed % IMPACT_SPARK_FRAME_DURATION) /
          IMPACT_SPARK_FRAME_DURATION) *
          IMPACT_SPARK_FRAME_COUNT
      )
      const frame = `ELECTRIC_SPARK/${frameIndex
        .toString()
        .padStart(3, "0")}.png`
      blueSprite.setFrame(frame)
      coreSprite.setFrame(frame)
      const fade =
        1 -
        clamp(
          (impactElapsed - IMPACT_DOME_FADE_START) /
            (IMPACT_DOME_DURATION - IMPACT_DOME_FADE_START)
        )
      blueSprite.setAlpha(fade)
      coreSprite.setAlpha(fade)
    }
    drawImpactFootprint(
      impactGroundGraphics,
      impactPoint,
      impactElapsed,
      impactScale
    )
    drawImpactDome(impactGraphics, impactPoint, impactElapsed, impactScale)
  }

  draw(0)
  const tween = scene.tweens.addCounter({
    from: 0,
    to: TRAVEL_DURATION + IMPACT_EFFECT_DURATION,
    duration: TRAVEL_DURATION + IMPACT_EFFECT_DURATION,
    delay: Math.max(0, delay ?? 0),
    onUpdate: (counter) => draw(counter.getValue() ?? 0),
    onComplete: () => {
      owner.destroy()
      impactMainBolt?.destroy()
      impactMainBoltCore?.destroy()
      for (const { blueSprite, coreSprite } of impactDomeBoltSprites) {
        blueSprite.destroy()
        coreSprite.destroy()
      }
      for (const { blueSprite, coreSprite } of impactSparkSprites) {
        blueSprite.destroy()
        coreSprite.destroy()
      }
    }
  })
  owner.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    impactGroundGraphics.destroy()
    impactGraphics.destroy()
  })
}
