import Phaser from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addAbilitySprite,
  GROUND_EFFECT_HEIGHT_RATIO,
  getQuadraticBezierPoint,
  getShadowWorldCenter,
  getSpriteVerticalAnchors,
  isBoardCell
} from "./helpers"

// Timeline, in ms from the cast. The server deals damage 250 ms after the cast,
// so the column reaches the target at STRIKE_CONTACT.
const CASTER_GLOW_RISE = 50
const CASTER_GLOW_FADE_START = 90
const CASTER_GLOW_END = 150
const SPHERE_GROW_START = 40
const SPHERE_GROW_END = 100
const SPHERE_RISE_START = 110
const SPHERE_RISE_END = 200
const SPHERE_TRAIL_END = 215
// The sphere crosses the sky from where it left the view to above the target.
const SKY_STREAK_START = 185
const SKY_STREAK_DURATION = 35
const SKY_STREAK_TAIL = 0.35
const SKY_FLARE_START = 215
const SKY_FLARE_GROW = 35
const SKY_FLARE_END = 290
const VORTEX_START = 220
const VORTEX_OPEN_DURATION = 120
const VORTEX_FADE_START = 380
const VORTEX_END = 490
const STRIKE_START = 220
const STRIKE_CONTACT = 250
// After contact the bolt jumps between variants to flicker.
const STRIKE_FLICKER_STEP = 40
// Frames 0-2 grow the bolt downward and must complete by contact.
const STRIKE_GROW_FRAMES = 3
const STRIKE_FRAME_DURATION = 55
const STRIKE_FRAME_COUNT = 7
const STRIKE_FADE_START = 390
const STRIKE_END = 480
const RING_START = STRIKE_CONTACT
const RING_DURATION = 380
const CRESCENT_START = 255
const CRESCENT_END = 680
const BRANCH_END = 560
const LAUNCH_FLASH_DURATION = 170
const SPHERE_TAIL_LENGTH = 90
const AREA_HIT_STAGGER = 9
const AREA_ARC_REACH = 50
const AREA_ARC_DURATION = 170
const AREA_BURST_DURATION = 170
const AREA_POINT_DURATION = 60
const AREA_SPARK_COUNT = 5
const AREA_SPARK_RESEED = 40
const AREA_DIRECTIONS = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1]
] as const
const BRANCH_RESEED = 55
const TOTAL_DURATION = 760

const SKY_HEIGHT = CELL_HEIGHT * 2.5
const SPHERE_RISE_DISTANCE = 320
const VORTEX_RADIUS = 46
const RING_MAX_RADIUS = CELL_WIDTH * 1.45
const STRIKE_FRAME_LENGTH = 128

const FUSION_BLUE_SHADOW = 0x0040b8
const FUSION_BLUE = 0x0063de
const FUSION_BLUE_HIGHLIGHT = 0x0094ef
const FUSION_CYAN = 0x4fdcff
const FUSION_PALE = 0xc8f8ff

const clamp = (value: number) => Phaser.Math.Clamp(value, 0, 1)

type Point = { x: number; y: number }

/** Deterministic pseudo-random value in [0, 1) so redraws flicker in steps. */
function hash(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

function getJaggedPoints(
  from: Point,
  to: Point,
  segments: number,
  amplitude: number,
  seed: number
) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  const normal = { x: -dy / length, y: dx / length }
  return Array.from({ length: segments + 1 }, (_, index) => {
    const t = index / segments
    const offset =
      index === 0 || index === segments
        ? 0
        : (hash(seed + index * 7.3) - 0.5) * 2 * amplitude
    return new Phaser.Math.Vector2(
      from.x + dx * t + normal.x * offset,
      from.y + dy * t + normal.y * offset
    )
  })
}

function strokeBolt(
  graphics: Phaser.GameObjects.Graphics,
  points: Phaser.Math.Vector2[],
  width: number,
  alpha: number
) {
  graphics.lineStyle(width + 2, FUSION_BLUE, alpha * 0.7)
  graphics.strokePoints(points, false)
  graphics.lineStyle(width, FUSION_CYAN, alpha)
  graphics.strokePoints(points, false)
  graphics.lineStyle(Math.max(1, width * 0.4), FUSION_PALE, alpha)
  graphics.strokePoints(points, false)
}

function drawSphere(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number,
  alpha: number
) {
  graphics.fillStyle(FUSION_BLUE, alpha * 0.22)
  graphics.fillCircle(center.x, center.y, radius * 1.25)
  graphics.fillStyle(FUSION_BLUE_SHADOW, alpha * 0.42)
  graphics.fillCircle(center.x, center.y, radius)
  graphics.fillStyle(FUSION_BLUE_HIGHLIGHT, alpha * 0.38)
  graphics.fillCircle(center.x, center.y, radius * 0.74)
  graphics.fillStyle(FUSION_CYAN, alpha * 0.7)
  graphics.fillCircle(center.x, center.y, radius * 0.42)
  graphics.fillStyle(0xffffff, alpha * 0.92)
  graphics.fillCircle(center.x, center.y, radius * 0.2)
  graphics.lineStyle(2, FUSION_CYAN, alpha * 0.9)
  graphics.strokeCircle(center.x, center.y, radius)
  graphics.lineStyle(1, FUSION_PALE, alpha * 0.45)
  graphics.strokeCircle(center.x, center.y, radius * 1.16)

  const seed = Math.floor(elapsed / 45)
  for (let crackle = 0; crackle < 5; crackle++) {
    const angle =
      (crackle / 5) * Math.PI * 2 + (hash(seed * 13 + crackle) - 0.5) * 1.1
    const direction = { x: Math.cos(angle), y: Math.sin(angle) }
    const length = radius * (0.55 + hash(seed * 5 + crackle * 3) * 0.6)
    const from = {
      x: center.x + direction.x * radius * 0.6,
      y: center.y + direction.y * radius * 0.6
    }
    const to = {
      x: center.x + direction.x * (radius + length),
      y: center.y + direction.y * (radius + length)
    }
    strokeBolt(
      graphics,
      getJaggedPoints(from, to, 4, radius * 0.18, seed * 31 + crackle),
      1.6,
      alpha * 0.9
    )
  }
}

function fillVerticalGlow(
  graphics: Phaser.GameObjects.Graphics,
  canvas: boolean,
  x: number,
  top: number,
  bottom: number,
  width: number,
  color: number,
  topAlpha: number,
  bottomAlpha: number
) {
  const half = width / 2
  const height = bottom - top
  if (height <= 0 || half <= 0) return
  if (canvas) {
    graphics.fillStyle(color, Math.max(topAlpha, bottomAlpha) * 0.4)
    graphics.fillRect(x - half * 0.5, top, half, height)
    return
  }
  // Transparent outer edges, opaque center line.
  graphics.fillGradientStyle(
    color,
    color,
    color,
    color,
    0,
    topAlpha,
    0,
    bottomAlpha
  )
  graphics.fillRect(x - half, top, half, height)
  graphics.fillGradientStyle(
    color,
    color,
    color,
    color,
    topAlpha,
    0,
    bottomAlpha,
    0
  )
  graphics.fillRect(x, top, half, height)
}

function drawEllipseArcPoints(
  center: Point,
  radiusX: number,
  radiusY: number,
  startAngle: number,
  span: number,
  steps: number
) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = startAngle + (span * index) / steps
    return new Phaser.Math.Vector2(
      center.x + Math.cos(angle) * radiusX,
      center.y + Math.sin(angle) * radiusY
    )
  })
}

function drawVortex(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number,
  scale: number
) {
  if (elapsed < VORTEX_START || elapsed >= VORTEX_END) return
  const open = Phaser.Math.Easing.Cubic.Out(
    clamp((elapsed - VORTEX_START) / VORTEX_OPEN_DURATION)
  )
  const fade =
    1 - clamp((elapsed - VORTEX_FADE_START) / (VORTEX_END - VORTEX_FADE_START))
  const alpha = Math.min(1, open * 1.6) * fade
  const radii = [0.45, 0.75, 1]
  radii.forEach((ratio, ring) => {
    const radiusX = VORTEX_RADIUS * scale * ratio * (0.3 + open * 0.7)
    const radiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO
    const direction = ring % 2 === 0 ? 1 : -1
    const rotation = direction * elapsed * 0.014 + ring * 1.3
    for (let dash = 0; dash < 3; dash++) {
      const points = drawEllipseArcPoints(
        center,
        radiusX,
        radiusY,
        rotation + (dash / 3) * Math.PI * 2,
        1.5,
        10
      )
      graphics.lineStyle(3.2, FUSION_BLUE, alpha * 0.75)
      graphics.strokePoints(points, false)
      graphics.lineStyle(1.3, FUSION_PALE, alpha * 0.95)
      graphics.strokePoints(points, false)
    }
  })
  graphics.fillStyle(FUSION_CYAN, alpha * 0.3)
  graphics.fillEllipse(
    center.x,
    center.y,
    VORTEX_RADIUS * scale * open,
    VORTEX_RADIUS * scale * open * GROUND_EFFECT_HEIGHT_RATIO
  )
}

function drawSkyFlare(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number
) {
  if (elapsed < SKY_FLARE_START || elapsed >= SKY_FLARE_END) return
  const grow = Phaser.Math.Easing.Cubic.Out(
    clamp((elapsed - SKY_FLARE_START) / SKY_FLARE_GROW)
  )
  const fade =
    1 - clamp((elapsed - STRIKE_CONTACT) / (SKY_FLARE_END - STRIKE_CONTACT))
  graphics.fillStyle(FUSION_CYAN, fade * 0.35)
  graphics.fillCircle(center.x, center.y, 4 + grow * 10)
  graphics.fillStyle(FUSION_CYAN, fade * 0.8)
  graphics.fillEllipse(center.x, center.y, grow * 96, 3)
  graphics.fillStyle(0xffffff, fade)
  graphics.fillCircle(center.x, center.y, 2 + grow * 4)
  graphics.fillEllipse(center.x, center.y, grow * 44, 1.5)
}

function drawSkyStreak(
  graphics: Phaser.GameObjects.Graphics,
  curve: { start: Point; control: Point; end: Point },
  elapsed: number
) {
  const progress =
    ((elapsed - SKY_STREAK_START) / SKY_STREAK_DURATION) * (1 + SKY_STREAK_TAIL)
  if (progress <= 0 || progress >= 1 + SKY_STREAK_TAIL) return
  const head = Math.min(progress, 1)
  const tail = Math.max(0, progress - SKY_STREAK_TAIL)
  const samples = 10
  let previous = getQuadraticBezierPoint(curve, tail)
  for (let index = 1; index <= samples; index++) {
    const t = tail + ((head - tail) * index) / samples
    const point = getQuadraticBezierPoint(curve, t)
    const weight = index / samples
    graphics.lineStyle(1 + weight * 5, FUSION_CYAN, weight * 0.8)
    graphics.lineBetween(previous.x, previous.y, point.x, point.y)
    graphics.lineStyle(0.6 + weight * 2, FUSION_PALE, weight)
    graphics.lineBetween(previous.x, previous.y, point.x, point.y)
    previous = point
  }
  if (progress <= 1) {
    const position = getQuadraticBezierPoint(curve, head)
    graphics.fillStyle(FUSION_CYAN, 0.45)
    graphics.fillCircle(position.x, position.y, 9)
    graphics.fillStyle(0xffffff, 1)
    graphics.fillCircle(position.x, position.y, 3.5)
  }
}

type Crescent = { phase: number; tilt: number; direction: number }

const CRESCENTS: Crescent[] = [
  { phase: 0, tilt: 1.3, direction: 1 },
  { phase: 2.1, tilt: 1.85, direction: -1 },
  { phase: 4.2, tilt: 0.5, direction: 1 }
]

function drawCrescents(
  front: Phaser.GameObjects.Graphics,
  back: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number,
  scale: number
) {
  if (elapsed < CRESCENT_START || elapsed >= CRESCENT_END) return
  const local = elapsed - CRESCENT_START
  const life = CRESCENT_END - CRESCENT_START
  const alpha = clamp(local / 40) * (1 - clamp((local - (life - 150)) / 150))
  const radiusX = (28 + Phaser.Math.Easing.Cubic.Out(local / life) * 12) * scale
  const radiusY = radiusX * 0.8
  const steps = 14
  const span = 2.3
  for (const crescent of CRESCENTS) {
    const start = crescent.phase + crescent.direction * local * 0.012
    const cos = Math.cos(crescent.tilt)
    const sin = Math.sin(crescent.tilt)
    const points = Array.from({ length: steps + 1 }, (_, index) => {
      const angle = start + (span * index) / steps
      const x = Math.cos(angle) * radiusX
      const y = Math.sin(angle) * radiusY
      return {
        x: center.x + x * cos - y * sin,
        y: center.y + x * sin + y * cos,
        isFront: Math.sin(angle) > 0
      }
    })
    for (let index = 0; index < steps; index++) {
      const a = points[index]
      const b = points[index + 1]
      const taper = Math.sin((Math.PI * (index + 0.5)) / steps)
      const width = 1 + taper * 4.5 * Math.min(scale, 1.3)
      const graphics = a.isFront && b.isFront ? front : back
      graphics.lineStyle(width + 2, FUSION_BLUE, alpha * 0.55)
      graphics.lineBetween(a.x, a.y, b.x, b.y)
      graphics.lineStyle(width, FUSION_CYAN, alpha * 0.9)
      graphics.lineBetween(a.x, a.y, b.x, b.y)
      graphics.lineStyle(Math.max(1, width * 0.4), 0xffffff, alpha)
      graphics.lineBetween(a.x, a.y, b.x, b.y)
    }
  }
}

function drawGroundImpact(
  graphics: Phaser.GameObjects.Graphics,
  ground: Point,
  elapsed: number
) {
  if (elapsed < STRIKE_CONTACT) return
  const glowProgress = clamp((elapsed - STRIKE_CONTACT) / 220)
  if (glowProgress < 1) {
    const glowWidth = 72 + glowProgress * 36
    graphics.fillStyle(FUSION_CYAN, (1 - glowProgress) * 0.45)
    graphics.fillEllipse(
      ground.x,
      ground.y,
      glowWidth,
      glowWidth * GROUND_EFFECT_HEIGHT_RATIO
    )
    graphics.fillStyle(FUSION_PALE, (1 - glowProgress) * 0.55)
    graphics.fillEllipse(
      ground.x,
      ground.y,
      glowWidth * 0.45,
      glowWidth * 0.45 * GROUND_EFFECT_HEIGHT_RATIO
    )
  }

  const local = elapsed - RING_START
  if (local < 0 || local >= RING_DURATION) return
  const progress = Phaser.Math.Easing.Cubic.Out(local / RING_DURATION)
  const radiusX = 14 + (RING_MAX_RADIUS - 14) * progress
  const radiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO
  const alpha = clamp(local / 30) * (1 - local / RING_DURATION) ** 0.8
  graphics.lineStyle(5, FUSION_BLUE, alpha * 0.6)
  graphics.strokeEllipse(ground.x, ground.y, radiusX * 2, radiusY * 2)
  graphics.lineStyle(2, FUSION_PALE, alpha)
  graphics.strokeEllipse(ground.x, ground.y, radiusX * 2, radiusY * 2)
}

function drawBranches(
  graphics: Phaser.GameObjects.Graphics,
  ground: Point,
  elapsed: number
) {
  if (elapsed < STRIKE_CONTACT || elapsed >= BRANCH_END) return
  const local = elapsed - STRIKE_CONTACT
  const alpha = 1 - clamp((local - 160) / (BRANCH_END - STRIKE_CONTACT - 160))
  const seed = Math.floor(local / BRANCH_RESEED)
  for (let branch = 0; branch < 4; branch++) {
    const angle =
      (branch / 4) * Math.PI * 2 + 0.4 + (hash(seed * 17 + branch) - 0.5) * 1.2
    const length = 30 + hash(seed * 3 + branch * 11) * 28
    const to = {
      x: ground.x + Math.cos(angle) * length,
      y: ground.y + Math.sin(angle) * length * GROUND_EFFECT_HEIGHT_RATIO
    }
    strokeBolt(
      graphics,
      getJaggedPoints(ground, to, 4, 6, seed * 23 + branch),
      1.5,
      alpha * 0.9
    )
  }
}

type AreaCell = { point: Point; delay: number }

/** Arcs jumping from the strike to each in-bounds cell of the 3x3 area, then a spark burst there. */
function drawAreaHits(
  graphics: Phaser.GameObjects.Graphics,
  ground: Point,
  cells: AreaCell[],
  elapsed: number
) {
  for (const [index, cell] of cells.entries()) {
    const local = elapsed - STRIKE_CONTACT - cell.delay
    if (local < 0) continue
    if (local < AREA_ARC_DURATION) {
      const reach = Phaser.Math.Easing.Cubic.Out(clamp(local / AREA_ARC_REACH))
      const alpha =
        1 -
        clamp((local - AREA_ARC_REACH) / (AREA_ARC_DURATION - AREA_ARC_REACH))
      const seed = Math.floor(local / BRANCH_RESEED) * 41 + index * 5
      const points = getJaggedPoints(ground, cell.point, 6, 7, seed)
      const visible = Math.max(2, Math.ceil(reach * points.length))
      strokeBolt(graphics, points.slice(0, visible), 2, alpha)
    }
    // Electric starburst where the arc lands: a brief white point and flickering sparks.
    const burstLocal = local - AREA_ARC_REACH
    if (burstLocal >= 0 && burstLocal < AREA_BURST_DURATION) {
      const { x, y } = cell.point
      if (burstLocal < AREA_POINT_DURATION) {
        const pointFade = 1 - burstLocal / AREA_POINT_DURATION
        graphics.fillStyle(FUSION_CYAN, pointFade * 0.6)
        graphics.fillCircle(x, y, 8 * pointFade + 3)
        graphics.fillStyle(0xffffff, pointFade)
        graphics.fillCircle(x, y, 4 * pointFade + 1.5)
      }
      const fade =
        1 -
        clamp(
          (burstLocal - AREA_BURST_DURATION * 0.5) / (AREA_BURST_DURATION * 0.5)
        )
      const extend = Phaser.Math.Easing.Cubic.Out(clamp(burstLocal / 30))
      const step = Math.floor(burstLocal / AREA_SPARK_RESEED)
      for (let spark = 0; spark < AREA_SPARK_COUNT; spark++) {
        const seed = step * 53 + index * 17 + spark * 7
        // Some sparks drop out on each step so the burst crackles.
        if (hash(seed + 0.5) < 0.25) continue
        // Mostly sideways so the sparks extend past the Pokemon standing there.
        const side = spark % 2 === 0 ? 0 : Math.PI
        const angle =
          spark === AREA_SPARK_COUNT - 1
            ? Math.PI / 2 + (hash(seed) - 0.5) * 0.8
            : side + (hash(seed) - 0.5) * 1.3
        const length = (24 + hash(seed + 3) * 16) * extend
        const to = {
          x: x + Math.cos(angle) * length,
          y: y + Math.sin(angle) * length * GROUND_EFFECT_HEIGHT_RATIO
        }
        strokeBolt(
          graphics,
          getJaggedPoints(cell.point, to, 3, 4, seed + 11),
          1.4,
          fade
        )
      }
    }
  }
}

function drawLaunchFlash(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  elapsed: number
) {
  const local = elapsed - SPHERE_RISE_START
  if (local < 0 || local >= LAUNCH_FLASH_DURATION) return
  const progress = local / LAUNCH_FLASH_DURATION
  const fade = (1 - progress) ** 1.2
  const width = 40 + Phaser.Math.Easing.Cubic.Out(progress) * 46
  graphics.fillStyle(FUSION_CYAN, fade * 0.35)
  graphics.fillEllipse(
    center.x,
    center.y,
    width * 0.8,
    width * 0.8 * GROUND_EFFECT_HEIGHT_RATIO
  )
  graphics.lineStyle(2.5, FUSION_CYAN, fade * 0.9)
  graphics.strokeEllipse(
    center.x,
    center.y,
    width,
    width * GROUND_EFFECT_HEIGHT_RATIO
  )
}

export const fusionBoltAnimation: AbilityAnimation = (args) => {
  const {
    scene,
    positionX,
    positionY,
    targetX,
    targetY,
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
  const findSprite = (x: number, y: number) =>
    pokemonsOnBoard.find(
      (pokemon) => pokemon.positionX === x && pokemon.positionY === y
    )
  const getGroundPoint = (x: number, y: number) => {
    const shadow = findSprite(x, y)?.shadow
    if (shadow?.active && shadow.frame) return getShadowWorldCenter(shadow)
    const [screenX, screenY] = transformEntityCoordinates(x, y, flip)
    return { x: screenX, y: screenY + CELL_HEIGHT * 0.12 }
  }
  const casterSprite = findSprite(positionX, positionY)
  const casterAnchors = getSpriteVerticalAnchors(casterSprite?.sprite)
  const casterGround = getGroundPoint(positionX, positionY)
  const targetSprite = findSprite(targetX, targetY)
  const targetAnchors = getSpriteVerticalAnchors(targetSprite?.sprite)
  const targetShadow = targetSprite?.shadow

  const sphereCenter = casterAnchors
    ? { x: casterAnchors.x, y: casterAnchors.center }
    : { x: cellX, y: cellY - 20 }
  const sphereRadius = casterAnchors
    ? Phaser.Math.Clamp(
        (casterAnchors.center - casterAnchors.top) * 1.1,
        22,
        38
      )
    : 28
  const ground =
    targetShadow?.active && targetShadow.frame
      ? getShadowWorldCenter(targetShadow)
      : { x: endX, y: endY + CELL_HEIGHT * 0.12 }
  const areaCells: AreaCell[] = AREA_DIRECTIONS.filter(([dx, dy]) =>
    isBoardCell(targetX + dx, targetY + dy)
  ).map(([dx, dy], index) => ({
    point: getGroundPoint(targetX + dx, targetY + dy),
    delay: index * AREA_HIT_STAGGER
  }))
  const body = targetAnchors
    ? { x: targetAnchors.x, y: targetAnchors.center }
    : { x: endX, y: endY - 18 }
  const sky = { x: ground.x, y: ground.y - SKY_HEIGHT }
  const getSphereRise = (elapsed: number) =>
    Phaser.Math.Easing.Quadratic.In(
      clamp(
        (elapsed - SPHERE_RISE_START) / (SPHERE_RISE_END - SPHERE_RISE_START)
      )
    )
  // The streak takes over from the sphere where it is when the streak starts.
  const streakStart = {
    x: sphereCenter.x,
    y: sphereCenter.y - getSphereRise(SKY_STREAK_START) * SPHERE_RISE_DISTANCE
  }
  const skyStreak = {
    start: streakStart,
    control: {
      x: (streakStart.x + sky.x) / 2,
      y: Math.min(streakStart.y, sky.y) - 70
    },
    end: sky
  }
  const scale = Math.min(1 + ap / 200, 1.5)
  const canvas = scene.renderer.type === Phaser.CANVAS

  const owner = scene.add.container(0, 0).setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const front = scene.add.graphics()
  owner.add(front)
  const groundGraphics = scene.add
    .graphics()
    .setDepth(DEPTH.ABILITY_GROUND_LEVEL)
  const back = scene.add.graphics().setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  scene.abilitiesVfxGroup?.add(owner)

  // Cyan copy of the caster above its image, synced each frame, so Zekrom lights up.
  const casterImage = casterSprite?.sprite
  const casterGlow =
    casterSprite &&
    casterImage?.active &&
    casterImage.texture.key !== "loading_pokeball"
      ? scene.add
          .sprite(0, 0, casterImage.texture.key, casterImage.frame.name)
          .setTintMode(Phaser.TintModes.FILL)
          .setTint(FUSION_PALE)
          .setAlpha(0)
      : undefined
  if (casterSprite && casterImage && casterGlow) {
    casterSprite.addAt(casterGlow, casterSprite.getIndex(casterImage) + 1)
  }
  const syncCasterGlow = (elapsed: number) => {
    if (!casterGlow?.active || !casterImage?.active) return
    const alpha =
      0.8 *
      clamp(elapsed / CASTER_GLOW_RISE) *
      (1 -
        clamp(
          (elapsed - CASTER_GLOW_FADE_START) /
            (CASTER_GLOW_END - CASTER_GLOW_FADE_START)
        ))
    casterGlow
      .setTexture(casterImage.texture.key, casterImage.frame.name)
      .setPosition(casterImage.x, casterImage.y)
      .setOrigin(casterImage.originX, casterImage.originY)
      .setScale(casterImage.scaleX, casterImage.scaleY)
      .setRotation(casterImage.rotation)
      .setFlip(casterImage.flipX, casterImage.flipY)
      .setVisible(casterImage.visible && alpha > 0)
      .setAlpha(alpha)
  }

  const strikeLength = ground.y - sky.y
  const strikeSprites = [
    { tint: FUSION_BLUE, thickness: 1.7 },
    { tint: 0xffffff, thickness: 0.8 }
  ].flatMap(({ tint, thickness }) => {
    const sprite = addAbilitySprite(scene, "FUSION_BOLT", ap, [sky.x, sky.y], {
      origin: [0, 0.5],
      scale: [strikeLength / STRIKE_FRAME_LENGTH, thickness * scale],
      apScaling: false,
      tint,
      tintMode: Phaser.TintModes.FILL,
      rotation: Math.PI / 2,
      depth: DEPTH.HIT_FX_ABOVE_POKEMON,
      alpha: 0,
      destroyOnComplete: false
    })
    if (!sprite) return []
    sprite.anims.stop()
    return [sprite]
  })

  const draw = (elapsed: number) => {
    if (!owner.active || !groundGraphics.active || !back.active) return
    front.clear()
    back.clear()
    groundGraphics.clear()

    // Caster: electric sphere, then rise out of view.
    if (elapsed < SPHERE_TRAIL_END) {
      // The sphere stops at the hand-off point; the sky streak continues from there.
      const rise = getSphereRise(Math.min(elapsed, SKY_STREAK_START))
      const grow = Phaser.Math.Easing.Back.Out(
        clamp(
          (elapsed - SPHERE_GROW_START) / (SPHERE_GROW_END - SPHERE_GROW_START)
        )
      )
      const position = {
        x: sphereCenter.x,
        y: sphereCenter.y - rise * SPHERE_RISE_DISTANCE
      }
      // Comet tail that follows the sphere instead of a bar anchored on the caster.
      const trailFade =
        1 -
        clamp(
          (elapsed - SKY_STREAK_START) / (SPHERE_TRAIL_END - SKY_STREAK_START)
        )
      const tailLength = Math.min(
        rise * SPHERE_RISE_DISTANCE,
        SPHERE_TAIL_LENGTH * (0.4 + rise * 0.6)
      )
      const radius = sphereRadius * grow * (1 - rise * 0.7)
      // Recede into the sky over the end of the rise instead of popping out.
      const recede = 1 - clamp((rise - 0.55) / 0.45)
      if (tailLength > 1) {
        fillVerticalGlow(
          front,
          canvas,
          position.x,
          position.y,
          position.y + tailLength,
          radius * 1.5,
          FUSION_CYAN,
          0.85 * trailFade * (0.4 + recede * 0.6),
          0
        )
        fillVerticalGlow(
          front,
          canvas,
          position.x,
          position.y,
          position.y + tailLength * 0.6,
          radius * 0.6,
          0xffffff,
          0.9 * trailFade * (0.4 + recede * 0.6),
          0
        )
      }
      // Residual glow on the caster as the sphere leaves it.
      const residual = 1 - clamp((elapsed - SPHERE_RISE_START) / 110)
      if (rise > 0 && residual > 0) {
        front.fillStyle(FUSION_CYAN, residual * 0.3)
        front.fillCircle(sphereCenter.x, sphereCenter.y, sphereRadius * 0.9)
      }
      if (elapsed < SKY_STREAK_START) {
        if (rise > 0) {
          // Stretch along the motion so the launch reads as speed.
          const stretch = Math.min(1, rise * 4)
          front.fillStyle(FUSION_CYAN, 0.45 * stretch * recede)
          front.fillEllipse(
            position.x,
            position.y + radius * 0.7 * stretch,
            radius * 1.7,
            radius * (2 + 2.4 * stretch)
          )
        }
        drawSphere(
          front,
          position,
          radius,
          elapsed,
          clamp((elapsed - SPHERE_GROW_START) / 30) * recede
        )
      }
    }

    syncCasterGlow(elapsed)
    drawSkyStreak(front, skyStreak, elapsed)
    drawSkyFlare(front, sky, elapsed)
    drawVortex(front, sky, elapsed, scale)

    // Strike column from the vortex to the target.
    const strikeActive = elapsed >= STRIKE_START && elapsed < STRIKE_END
    const strikeAlpha = strikeActive
      ? 1 -
        clamp((elapsed - STRIKE_FADE_START) / (STRIKE_END - STRIKE_FADE_START))
      : 0
    const frameIndex =
      elapsed < STRIKE_CONTACT
        ? Math.floor(
            clamp((elapsed - STRIKE_START) / (STRIKE_CONTACT - STRIKE_START)) *
              STRIKE_GROW_FRAMES
          )
        : Math.min(
            STRIKE_FRAME_COUNT - 1,
            STRIKE_GROW_FRAMES +
              Math.floor((elapsed - STRIKE_CONTACT) / STRIKE_FRAME_DURATION)
          )
    const flickerStep = Math.floor(
      (elapsed - STRIKE_CONTACT) / STRIKE_FLICKER_STEP
    )
    const flickering = elapsed >= STRIKE_CONTACT
    const strikeOffset = flickering
      ? (hash(flickerStep * 3 + 1) - 0.5) * 8 * scale
      : 0
    const flicker = flickering ? 0.6 + 0.4 * hash(flickerStep * 7 + 2) : 1
    for (const sprite of strikeSprites) {
      if (!sprite.active) continue
      sprite.setAlpha(strikeAlpha * flicker)
      sprite.setX(sky.x + strikeOffset)
      sprite.setFlipY(flickering && flickerStep % 2 === 1)
      if (strikeActive) {
        sprite.setFrame(
          `FUSION_BOLT/${frameIndex.toString().padStart(3, "0")}.png`
        )
      }
    }
    if (strikeActive) {
      const reach = Phaser.Math.Easing.Cubic.Out(
        clamp((elapsed - STRIKE_START) / (STRIKE_CONTACT - STRIKE_START))
      )
      fillVerticalGlow(
        front,
        canvas,
        sky.x + strikeOffset * 0.5,
        sky.y,
        sky.y + strikeLength * reach,
        34 * scale * (0.8 + 0.2 * flicker),
        FUSION_CYAN,
        0.28 * strikeAlpha * flicker,
        0.55 * strikeAlpha * flicker
      )
    }

    drawLaunchFlash(back, casterGround, elapsed)
    drawGroundImpact(groundGraphics, ground, elapsed)
    drawAreaHits(back, ground, areaCells, elapsed)
    drawBranches(front, ground, elapsed)
    drawCrescents(front, back, body, elapsed, scale)
  }

  draw(0)
  const tween = scene.tweens.addCounter({
    from: 0,
    to: TOTAL_DURATION,
    duration: TOTAL_DURATION,
    delay: Math.max(0, delay ?? 0),
    onUpdate: (counter) => draw(counter.getValue() ?? 0),
    onComplete: () => owner.destroy()
  })
  owner.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    groundGraphics.destroy()
    back.destroy()
    for (const sprite of strikeSprites) sprite.destroy()
    casterGlow?.destroy()
  })
}
