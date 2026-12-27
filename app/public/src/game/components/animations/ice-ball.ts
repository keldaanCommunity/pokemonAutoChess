import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage is applied at the cast.
// A faceted ice ball rolls along the ground into the target, grinds
// against it, then shatters into chunks.
const DURATION = 920
const ROLL = 300
// The ball keeps spinning against the target before it breaks.
const GRIND = 200
const SHATTER = ROLL + GRIND
const GRIND_SPIN = 0.25
const GRIND_SPRAY = 5
const GRIND_SPRAY_LIFETIME = 260
const BALL_RADIUS = 15
const BALL_FORM = 60
// The ball starts in front of the caster and stops against the target.
const START_OFFSET = 16
const END_OFFSET = 10
const GRIND_PUSH = 5
const TRAIL_PUFFS = 6
const TRAIL_LIFETIME = 250
const FLASH_LIFETIME = 130
const CHUNKS = 10
const CHUNK_LIFETIME = 410
const CHUNK_GRAVITY = 0.0011
const SHATTER_PUFFS = 3
const SHATTER_PUFF_LIFETIME = 360
const TARGET_TINT = { rise: [ROLL, ROLL + 60], fade: [560, 640] }
const CASTER_TINT = { rise: [0, 80], fade: [120, 300] }

const ICE_BODY = 0xe6eeff
const ICE_FACET = 0xb8d2fa
const ICE_EDGE = 0x6fa8f0
const ICE_CORE = 0x7cf0ff
const ICE_CYAN = 0xa8f4ff
const FLASH_OUTER = 0x9de4ff
const MIST = 0xeef0ff
const FROST_TINT = 0xd8eeff

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/** Polygon around (x, y) from local points, rotated then squashed along `dir`. */
function toWorld(
  local: [number, number][],
  x: number,
  y: number,
  rotation: number,
  dir: Point = { x: 1, y: 0 },
  along = 1,
  across = 1
) {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  return local.map(([lx, ly]) => {
    const rx = lx * cos - ly * sin
    const ry = lx * sin + ly * cos
    const a = rx * dir.x + ry * dir.y
    const p = -rx * dir.y + ry * dir.x
    return new Phaser.Math.Vector2(
      x + a * along * dir.x - p * across * dir.y,
      y + a * along * dir.y + p * across * dir.x
    )
  })
}

const hexagon = (radius: number): [number, number][] =>
  Array.from({ length: 6 }, (_, index) => {
    const angle = (index / 6) * Math.PI * 2 + Math.PI / 6
    return [Math.cos(angle) * radius, Math.sin(angle) * radius]
  })

const BALL_OUTLINE = hexagon(BALL_RADIUS)
const BALL_INNER = hexagon(BALL_RADIUS * 0.5)

/** Translucent faceted shell with a glowing cyan core. */
function drawBall(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  rotation: number,
  scale: number,
  dir: Point,
  along: number,
  across: number,
  alpha: number
) {
  const outline = toWorld(
    BALL_OUTLINE.map(([lx, ly]) => [lx * scale, ly * scale]),
    x,
    y,
    rotation,
    dir,
    along,
    across
  )
  const inner = toWorld(
    BALL_INNER.map(([lx, ly]) => [lx * scale, ly * scale]),
    x,
    y,
    rotation,
    dir,
    along,
    across
  )
  graphics.fillStyle(ICE_BODY, 0.82 * alpha)
  graphics.fillPoints(outline, true)
  // Three shaded facets around the inner face give the gem its volume.
  graphics.fillStyle(ICE_FACET, 0.85 * alpha)
  for (let index = 0; index < 6; index += 2) {
    graphics.fillPoints(
      [
        outline[index],
        outline[(index + 1) % 6],
        inner[(index + 1) % 6],
        inner[index]
      ],
      true
    )
  }
  graphics.fillStyle(ICE_CORE, 0.75 * alpha)
  graphics.fillCircle(x, y, BALL_RADIUS * 0.45 * scale)
  graphics.fillStyle(0xffffff, 0.6 * alpha)
  graphics.fillCircle(x, y, BALL_RADIUS * 0.2 * scale)
  graphics.lineStyle(1, ICE_EDGE, 0.7 * alpha)
  graphics.strokePoints(inner, true)
  for (let index = 0; index < 6; index++) {
    graphics.lineBetween(
      outline[index].x,
      outline[index].y,
      inner[index].x,
      inner[index].y
    )
  }
  graphics.lineStyle(2, ICE_EDGE, alpha)
  graphics.strokePoints(outline, true)
  // Fixed light from the top left, independent of the roll.
  graphics.fillStyle(0xffffff, 0.95 * alpha)
  graphics.fillRect(
    x - BALL_RADIUS * 0.6 * scale,
    y - BALL_RADIUS * 0.6 * scale,
    4 * scale,
    4 * scale
  )
}

/** Teardrop flash thrown along `angle`. */
function drawFlash(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  size: number,
  alpha: number
) {
  const shape = (radius: number) =>
    Array.from({ length: 20 }, (_, index) => {
      const theta = (index / 20) * Math.PI * 2
      const reach = radius * (1 + 0.4 * Math.cos(theta))
      return new Phaser.Math.Vector2(
        x + Math.cos(theta + angle) * reach,
        y + Math.sin(theta + angle) * reach * 0.8
      )
    })
  graphics.fillStyle(FLASH_OUTER, 0.85 * alpha)
  graphics.fillPoints(shape(size), true)
  graphics.fillStyle(0xffffff, alpha)
  graphics.fillPoints(shape(size * 0.55), true)
}

export const iceBallAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0
}) => {
  const hasCaster = isBoardCell(positionX, positionY)
  const casterCell = hasCaster
    ? transformEntityCoordinates(positionX, positionY, flip)
    : [0, 0]
  const casterSprite = hasCaster
    ? findPokemonAt(pokemonsOnBoard, positionX, positionY)
    : undefined
  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const targetSprite = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined

  const trail = Array.from({ length: TRAIL_PUFFS }, (_, index) => ({
    fraction: (index + 1) / (TRAIL_PUFFS + 1) + random(-0.04, 0.04),
    size: random(10, 13),
    drift: random(-3, 3),
    phase: random(0, Math.PI * 2)
  }))
  // A ring of chunks bursting all around the target, in front and behind.
  const chunks = Array.from({ length: CHUNKS }, (_, index) => {
    return {
      angle: (index / CHUNKS) * Math.PI * 2 + random(-0.2, 0.2),
      height: random(12, 26),
      speed: random(0.07, 0.12),
      lift: random(0.12, 0.22),
      spin: random(-0.015, 0.015),
      rotation: random(0, Math.PI * 2),
      mix: random(0, 0.6),
      shape: Array.from({ length: 5 }, (_, corner): [number, number] => {
        const theta = (corner / 5) * Math.PI * 2 + random(-0.25, 0.25)
        const radius = random(6, 9)
        return [Math.cos(theta) * radius, Math.sin(theta) * radius]
      })
    }
  })
  const spray = Array.from({ length: GRIND_SPRAY }, (_, index) => ({
    side: index % 2 === 0 ? 1 : -1,
    spread: random(0.9, 1.5),
    size: random(9, 12),
    phase: random(0, Math.PI * 2),
    start: ROLL + 15 + index * 30
  }))
  const shatterPuffs = Array.from({ length: SHATTER_PUFFS }, (_, index) => ({
    angle: (index / SHATTER_PUFFS) * Math.PI * 2 + random(-0.4, 0.4),
    size: random(10, 13),
    phase: random(0, Math.PI * 2),
    start: SHATTER + index * 40
  }))

  const casterOverlay = addPokemonTintOverlay(scene, casterSprite, FROST_TINT)
  const targetOverlay = addPokemonTintOverlay(scene, targetSprite, FROST_TINT)

  const [back, front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: DURATION,
    delay,
    companions: [casterOverlay, targetOverlay],
    onUpdate: (elapsed) => {
      syncPokemonTintOverlay(
        casterOverlay,
        casterSprite?.sprite,
        0.35 * tintAlpha(elapsed, CASTER_TINT)
      )
      syncPokemonTintOverlay(
        targetOverlay,
        targetSprite?.sprite,
        0.5 * tintAlpha(elapsed, TARGET_TINT)
      )
      if (!hasCaster || !hasTarget) return
      const from = getPokemonAnchors(casterSprite, {
        x: casterCell[0],
        y: casterCell[1]
      })
      const to = getPokemonAnchors(targetSprite, {
        x: targetCell[0],
        y: targetCell[1]
      })
      drawSequence(elapsed, from, to)
    }
  })

  const tintAlpha = (
    elapsed: number,
    { rise, fade }: { rise: number[]; fade: number[] }
  ) =>
    clamp01((elapsed - rise[0]) / (rise[1] - rise[0])) *
    (1 - clamp01((elapsed - fade[0]) / (fade[1] - fade[0])))

  const drawSequence = (elapsed: number, from: Point, to: Point) => {
    const dx = to.x - from.x
    const dy = to.y - from.y
    const length = Math.hypot(dx, dy) || 1
    const dir = { x: dx / length, y: dy / length }
    const angle = Math.atan2(dy, dx)
    const travel = Math.max(0, length - START_OFFSET - END_OFFSET)
    const start = {
      x: from.x + dir.x * START_OFFSET,
      y: from.y + dir.y * START_OFFSET
    }
    // Ball center height at contact (resting on a flat edge).
    const lift = BALL_RADIUS * Math.cos(Math.PI / 6)
    const rollSign = dir.x < -0.1 ? -1 : 1
    const pathPoint = (fraction: number) => ({
      x: start.x + dir.x * travel * fraction,
      y: start.y + dir.y * travel * fraction
    })

    // Snow dust kicked up where the ball passed.
    for (const puff of trail) {
      const born = Math.sqrt(puff.fraction) * ROLL
      const p = (elapsed - born) / TRAIL_LIFETIME
      if (p < 0 || p >= 1) continue
      const point = pathPoint(puff.fraction)
      drawSmokeCloud(
        back,
        point.x - dir.x * 6 - dir.y * puff.drift,
        point.y - 3 - p * 4 + dir.x * puff.drift * 0.5,
        puff.size * (0.7 + p * 0.5),
        puff.size * (0.5 + p * 0.3),
        MIST,
        0.95 * clamp01(p * 6) * (1 - clamp01((p - 0.4) / 0.6)) ** 1.5,
        puff.phase + p * 2
      )
    }

    if (elapsed < SHATTER) {
      const t = clamp01(elapsed / ROLL)
      const distance =
        travel * Phaser.Math.Easing.Quadratic.In(t) +
        GRIND_PUSH *
          Phaser.Math.Easing.Quadratic.Out(clamp01((elapsed - ROLL) / GRIND))
      const grind = clamp01((elapsed - ROLL) / 60)
      // Keep spinning in place while it grinds against the target.
      const roll =
        (rollSign * (distance + Math.max(0, elapsed - ROLL) * GRIND_SPIN)) /
        BALL_RADIUS
      const scale = 0.6 + 0.4 * clamp01(elapsed / BALL_FORM)
      const alpha = clamp01(elapsed / 40)
      // A hexagon rolling on a corner lifts its center: highest on a
      // vertex, lowest on a flat edge.
      const step = Math.PI / 3
      const phase = ((roll % step) + step) % step
      const height =
        BALL_RADIUS * scale * Math.cos(Math.min(phase, step - phase))
      const groundX = start.x + dir.x * distance
      const groundY = start.y + dir.y * distance
      back.fillStyle(0x000000, 0.3 * alpha)
      back.fillEllipse(
        groundX,
        groundY,
        BALL_RADIUS * 1.6 * scale,
        BALL_RADIUS * 1.6 * scale * GROUND_EFFECT_HEIGHT_RATIO
      )
      drawBall(
        front,
        groundX,
        groundY - height,
        roll,
        scale,
        dir,
        1 - 0.18 * grind,
        1 + 0.1 * grind,
        alpha
      )
    }

    const contact = {
      x: start.x + dir.x * (travel + GRIND_PUSH),
      y: start.y + dir.y * (travel + GRIND_PUSH) - lift
    }
    const flash = (elapsed - ROLL) / FLASH_LIFETIME
    if (flash >= 0 && flash < 1) {
      drawFlash(
        front,
        contact.x + dir.x * BALL_RADIUS * 0.6,
        contact.y + dir.y * BALL_RADIUS * 0.6,
        angle,
        14 * (0.5 + 0.5 * flash),
        1 - flash * flash
      )
    }

    // Snow sprayed up and back from the grinding contact.
    for (const puff of spray) {
      const p = (elapsed - puff.start) / GRIND_SPRAY_LIFETIME
      if (p < 0 || p >= 1) continue
      const sprayAngle = angle + Math.PI + puff.side * puff.spread
      const reach = 26 * Phaser.Math.Easing.Quadratic.Out(p)
      drawSmokeCloud(
        front,
        contact.x + dir.x * BALL_RADIUS * 0.5 + Math.cos(sprayAngle) * reach,
        contact.y + lift * 0.6 + Math.sin(sprayAngle) * reach * 0.5 - p * 18,
        puff.size * (0.7 + p * 0.5),
        puff.size * (0.55 + p * 0.35),
        MIST,
        0.95 * clamp01(p * 6) * (1 - clamp01((p - 0.4) / 0.6)) ** 1.5,
        puff.phase + p * 2
      )
    }

    const local = elapsed - SHATTER
    if (local < 0) return
    const burst = local / 90
    if (burst < 1) {
      drawFlash(
        front,
        contact.x,
        contact.y,
        angle,
        12 * (0.6 + 0.6 * burst),
        1 - burst
      )
    }
    for (const puff of shatterPuffs) {
      const p = (elapsed - puff.start) / SHATTER_PUFF_LIFETIME
      if (p < 0 || p >= 1) continue
      const reach = 22 * Phaser.Math.Easing.Quadratic.Out(p)
      const puffAngle = angle + puff.angle
      drawSmokeCloud(
        Math.sin(puffAngle) < 0 ? back : front,
        contact.x + Math.cos(puffAngle) * reach,
        contact.y + lift * 0.5 + Math.sin(puffAngle) * reach * 0.5 - p * 6,
        puff.size * (0.7 + p * 0.5),
        puff.size * (0.55 + p * 0.35),
        MIST,
        0.8 * clamp01(p * 6) * (1 - p) ** 1.3,
        puff.phase + p * 2
      )
    }
    const c = local / CHUNK_LIFETIME
    if (c >= 1) return
    for (const chunk of chunks) {
      const chunkAngle = chunk.angle
      const spread = 14 + chunk.speed * local
      // Height above the ground: thrown up, then lands and skids.
      const height = Math.max(
        0,
        chunk.height + chunk.lift * local - CHUNK_GRAVITY * local * local
      )
      const x = to.x + Math.cos(chunkAngle) * spread
      const y =
        to.y +
        Math.sin(chunkAngle) * spread * GROUND_EFFECT_HEIGHT_RATIO -
        height
      const alpha = 1 - clamp01((c - 0.6) / 0.4)
      const fill = interpolateColor(ICE_BODY, ICE_CYAN, chunk.mix)
      const points = toWorld(
        chunk.shape,
        x,
        y,
        chunk.rotation + chunk.spin * local
      )
      const layer = Math.sin(chunkAngle) < 0 ? back : front
      layer.fillStyle(fill, 0.92 * alpha)
      layer.fillPoints(points, true)
      layer.fillStyle(ICE_FACET, 0.9 * alpha)
      layer.fillPoints([points[0], points[1], points[2]], true)
      layer.lineStyle(1.5, ICE_EDGE, alpha)
      layer.strokePoints(points, true)
      layer.fillStyle(0xffffff, alpha)
      layer.fillRect(x - 2, y - 2, 2, 2)
    }
  }
}
