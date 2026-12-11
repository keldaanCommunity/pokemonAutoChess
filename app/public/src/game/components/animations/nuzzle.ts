import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  findPokemonAt,
  getPokemonAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms. Damage and paralysis are applied at the cast. The client
// moves any unit over ~480 ms whatever the distance, so the caster's dash is
// sped up to DASH_DURATION; the contact plays when it stops, at MAX_CONTACT at
// the latest (no dash, or the caster walks on to a new target).
const DASH_DURATION = 180
const MAX_CONTACT = 300
const AFTER_CONTACT = 620
export const NUZZLE_DURATION = MAX_CONTACT + AFTER_CONTACT

const CHEEK_SPARK_LIFETIME = 240
const CHEEK_SPARK_STARTS = [0, 60, 120]
const TRAIL_INTERVAL = 30
const TRAIL_LIFETIME = 260
const TRAIL_POOL = 18
const TINT_RISE = 60
const TINT_HOLD = 250
const TINT_FADE = 450
const TINT_ALPHA = 0.7
const ARC_COUNT = 3
const ARC_LIFETIME = 360
const FLASH_LIFETIME = 220
const BOLT_COUNT = 5
const HEART_COUNT = 3
const LINGER_COUNT = 3

const YELLOW = 0xffe94a
const GOLD = 0xf0b800
const WHITE = 0xffffe0
const OUTLINE = 0x7a5200
const PINK = 0xff86b8
const PINK_DARK = 0xb8306a
const TINT = 0xfff070

const random = Phaser.Math.FloatBetween
const point = (x: number, y: number) => new Phaser.Math.Vector2(x, y)

/** Zigzag polyline from its precomputed unit offsets, scaled and rotated. */
function zigzagPoints(
  x: number,
  y: number,
  angle: number,
  length: number,
  kinks: number[]
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return kinks.map((side, index) => {
    const along = (index / (kinks.length - 1)) * length
    const across = side * length * 0.22
    return point(x + cos * along - sin * across, y + sin * along + cos * across)
  })
}

function drawBolt(
  graphics: GameObjects.Graphics,
  points: Phaser.Math.Vector2[],
  width: number,
  alpha: number
) {
  if (alpha <= 0 || points.length < 2) return
  graphics.lineStyle(width + 3, OUTLINE, 0.85 * alpha * alpha)
  graphics.strokePoints(points, false)
  graphics.lineStyle(width, YELLOW, alpha)
  graphics.strokePoints(points, false)
  graphics.lineStyle(Math.max(1, width - 2), WHITE, alpha)
  graphics.strokePoints(points, false)
}

/** Crescent sweeping `span` radians along an ellipse around (x, y). */
function drawCrescent(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  rx: number,
  ry: number,
  start: number,
  span: number,
  thickness: number,
  alpha: number
) {
  if (alpha <= 0) return
  const steps = 10
  const outer: Phaser.Math.Vector2[] = []
  const inner: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const angle = start + span * t
    const bulge = Math.sin(t * Math.PI) * thickness
    outer.push(point(x + Math.cos(angle) * rx, y + Math.sin(angle) * ry))
    inner.push(
      point(
        x + Math.cos(angle) * (rx - bulge),
        y + Math.sin(angle) * (ry - bulge)
      )
    )
  }
  const shape = [...outer, ...inner.reverse()]
  graphics.fillStyle(GOLD, alpha)
  graphics.fillPoints(shape, true)
  graphics.lineStyle(1, OUTLINE, 0.7 * alpha * alpha)
  graphics.strokePoints(shape, true)
  graphics.lineStyle(2, WHITE, 0.9 * alpha)
  graphics.strokePoints(outer.slice(2, -2), false)
}

function drawStarburst(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  rays: number[],
  rotation: number,
  alpha: number
) {
  if (alpha <= 0) return
  const shape = (scale: number) =>
    rays.flatMap((length, index) => {
      const angle = rotation + (index / rays.length) * Math.PI * 2
      const between = angle + Math.PI / rays.length
      return [
        point(
          x + Math.cos(angle) * radius * length * scale,
          y + Math.sin(angle) * radius * length * scale
        ),
        point(
          x + Math.cos(between) * radius * 0.38 * scale,
          y + Math.sin(between) * radius * 0.38 * scale
        )
      ]
    })
  graphics.fillStyle(GOLD, 0.9 * alpha)
  graphics.fillPoints(shape(1), true)
  graphics.fillStyle(YELLOW, alpha)
  graphics.fillPoints(shape(0.78), true)
  graphics.fillStyle(WHITE, alpha)
  graphics.fillPoints(shape(0.5), true)
}

function drawHeart(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number
) {
  if (alpha <= 0) return
  const lobe = size * 0.3
  const fill = (color: number, grow: number, a: number) => {
    graphics.fillStyle(color, a)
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
  fill(PINK_DARK, 1, alpha)
  fill(PINK, 0, alpha)
  graphics.fillStyle(0xffffff, 0.85 * alpha)
  graphics.fillRect(x - lobe - 1, y - lobe, 2, 2)
}

const kinks = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    index === 0 || index === count - 1
      ? 0
      : (index % 2 === 0 ? 1 : -1) * random(0.5, 1)
  )

export const nuzzleAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0
}) => {
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterFallback = { x: casterCell[0], y: casterCell[1] }
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const targetFallback = { x: targetCell[0], y: targetCell[1] }
  const target = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const overlay = hasTarget
    ? addPokemonTintOverlay(scene, target, TINT)
    : undefined

  const cheekSparks = CHEEK_SPARK_STARTS.flatMap((start) =>
    [-1, 1].map((side) => ({
      start: start + random(0, 25),
      side,
      angle: side < 0 ? Math.PI + random(0.2, 0.7) : -random(0.2, 0.7),
      length: random(18, 24),
      kinks: kinks(4)
    }))
  )
  const trailShapes = Array.from({ length: TRAIL_POOL }, () => ({
    offset: random(-12, 12),
    tilt: random(-0.6, 0.6),
    length: random(22, 30),
    kinks: kinks(4)
  }))
  const arcs = Array.from({ length: ARC_COUNT }, (_, index) => ({
    start: index * 45,
    angle: (index / ARC_COUNT) * Math.PI * 2 + random(-0.3, 0.3),
    grow: random(0.9, 1.1),
    direction: index % 2 === 0 ? 1 : -1
  }))
  const flashRays = Array.from({ length: 10 }, (_, index) =>
    index % 2 === 0 ? random(0.9, 1.1) : random(0.6, 0.78)
  )
  const flashRotation = random(0, Math.PI)
  const bolts = Array.from({ length: BOLT_COUNT }, (_, index) => ({
    start: 40 + index * 30 + random(0, 20),
    angle:
      (index / BOLT_COUNT) * Math.PI * 2 + random(-0.35, 0.35) - Math.PI / 2,
    length: random(18, 26),
    kinks: kinks(5)
  }))
  const hearts = Array.from({ length: HEART_COUNT }, (_, index) => ({
    start: 80 + index * 90 + random(0, 30),
    offsetX: (index - (HEART_COUNT - 1) / 2) * 16 + random(-4, 4),
    sway: random(0, Math.PI * 2),
    size: random(6, 8)
  }))
  const lingers = Array.from({ length: LINGER_COUNT }, (_, index) => ({
    start: 250 + index * 70 + random(0, 40),
    angle: random(0, Math.PI * 2),
    distance: random(18, 28),
    size: random(4, 6)
  }))

  let contactAt: number | undefined
  let dashStarted = false
  let boostedMove: string | undefined
  let lastTrailAt = -TRAIL_INTERVAL
  let previous = { x: caster?.x ?? 0, y: caster?.y ?? 0 }
  const trail: { x: number; y: number; angle: number; at: number }[] = []

  const [below, front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON] as const,
    duration: NUZZLE_DURATION,
    delay,
    companions: [overlay],
    onUpdate: (elapsed) => {
      const moving = caster?.active === true && caster.moveManager.isRunning
      if (contactAt === undefined) {
        if (moving && caster) {
          dashStarted = true
          // Speed up each move started before the contact, once: the next
          // regular move sets its own speed again (battle-manager).
          // battle-manager moves the sprite toward its current cell.
          const mover = caster.moveManager
          const move = `${caster.positionX},${caster.positionY}`
          if (move !== boostedMove) {
            boostedMove = move
            const [toX, toY] = transformEntityCoordinates(
              caster.positionX,
              caster.positionY,
              flip
            )
            const remaining = Math.hypot(toX - caster.x, toY - caster.y)
            mover.setSpeed(
              Math.max(mover.speed, (remaining * 1000) / DASH_DURATION)
            )
          }
        }
        if ((dashStarted && !moving) || elapsed >= MAX_CONTACT)
          contactAt = Math.min(elapsed, MAX_CONTACT)
      }

      // Cheek sparks, following the caster.
      const casterAnchors = getPokemonAnchors(
        caster?.active ? caster : undefined,
        casterFallback,
        40
      )
      const cheekY =
        casterAnchors.top + (casterAnchors.center - casterAnchors.top) * 0.7
      for (const spark of cheekSparks) {
        const t = clamp01((elapsed - spark.start) / CHEEK_SPARK_LIFETIME)
        if (t <= 0 || t >= 1) continue
        const x = casterAnchors.x + spark.side * 12
        drawBolt(
          front,
          zigzagPoints(
            x + spark.side * t * 8,
            cheekY - t * 5,
            spark.angle,
            spark.length * (0.6 + 0.4 * Math.min(1, t * 3)),
            spark.kinks
          ),
          4,
          1 - Phaser.Math.Easing.Cubic.In(t)
        )
      }

      // Crackling trail while the caster moves.
      if (
        moving &&
        contactAt === undefined &&
        caster &&
        elapsed - lastTrailAt >= TRAIL_INTERVAL
      ) {
        const dx = caster.x - previous.x
        const dy = caster.y - previous.y
        if (Math.hypot(dx, dy) > 1) {
          trail.push({
            x: caster.x,
            y: casterAnchors.center,
            angle: Math.atan2(dy, dx),
            at: elapsed
          })
        }
        previous = { x: caster.x, y: caster.y }
        lastTrailAt = elapsed
      }
      trail.forEach((mark, index) => {
        const t = clamp01((elapsed - mark.at) / TRAIL_LIFETIME)
        if (t >= 1) return
        const shape = trailShapes[index % TRAIL_POOL]!
        const normal = mark.angle + Math.PI / 2
        drawBolt(
          below,
          zigzagPoints(
            mark.x + Math.cos(normal) * shape.offset,
            mark.y + Math.sin(normal) * shape.offset,
            mark.angle + Math.PI + shape.tilt,
            shape.length * (1 - 0.4 * t),
            shape.kinks
          ),
          4,
          1 - t * t
        )
      })

      if (contactAt === undefined || !hasTarget) return
      const contact = elapsed - contactAt
      if (contact < 0) return

      const targetAnchors = getPokemonAnchors(
        target?.active ? target : undefined,
        targetFallback
      )
      const cx = targetAnchors.x
      const cy = targetAnchors.center
      const bodyHalf = Math.max(14, targetAnchors.y - targetAnchors.center)

      // Yellow electric coat on the target.
      const tint =
        contact < TINT_RISE
          ? contact / TINT_RISE
          : contact < TINT_HOLD
            ? 1
            : 1 - clamp01((contact - TINT_HOLD) / (TINT_FADE - TINT_HOLD))
      syncPokemonTintOverlay(overlay, target?.sprite, TINT_ALPHA * tint)

      // Rubbing crescents swirling around the body.
      for (const arc of arcs) {
        const t = clamp01((contact - arc.start) / ARC_LIFETIME)
        if (t <= 0 || t >= 1) continue
        const ease = Phaser.Math.Easing.Quadratic.Out(t)
        const rx = (bodyHalf + 12) * arc.grow * (0.85 + 0.2 * ease)
        drawCrescent(
          front,
          cx,
          cy,
          rx,
          rx * 1.1,
          arc.angle + arc.direction * ease * Math.PI * 1.4,
          1.7,
          // Thins out rather than fading, so the gold never turns muddy.
          6 * (t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4),
          t < 0.75 ? 1 : 1 - Phaser.Math.Easing.Cubic.In((t - 0.75) / 0.25)
        )
      }

      // Spiky flash at contact.
      const flash = clamp01(contact / FLASH_LIFETIME)
      if (flash < 1) {
        const grow = Phaser.Math.Easing.Back.Out(clamp01(contact / 80))
        drawStarburst(
          front,
          cx,
          cy,
          26 * (0.4 + 0.6 * grow),
          flashRays,
          flashRotation + flash * 0.4,
          1 - Phaser.Math.Easing.Cubic.In(flash)
        )
      }

      // Bolts leaping outward.
      for (const bolt of bolts) {
        const t = clamp01((contact - bolt.start) / 200)
        if (t <= 0 || t >= 1) continue
        const ease = Phaser.Math.Easing.Quadratic.Out(t)
        const distance = 12 + ease * 18
        drawBolt(
          front,
          zigzagPoints(
            cx + Math.cos(bolt.angle) * distance,
            cy + Math.sin(bolt.angle) * distance,
            bolt.angle,
            bolt.length * (0.7 + 0.3 * ease),
            bolt.kinks
          ),
          3,
          t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4
        )
      }

      // Hearts rising above the head.
      for (const heart of hearts) {
        const t = clamp01((contact - heart.start) / 400)
        if (t <= 0 || t >= 1) continue
        drawHeart(
          front,
          cx + heart.offsetX + Math.sin(heart.sway + t * 6) * 3,
          targetAnchors.top - 4 - Phaser.Math.Easing.Quadratic.Out(t) * 22,
          heart.size * (t < 0.2 ? 0.6 + 2 * t : 1),
          t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4
        )
      }

      // A few sparks lingering on the body.
      for (const linger of lingers) {
        const t = clamp01((contact - linger.start) / 260)
        if (t <= 0 || t >= 1) continue
        const x = cx + Math.cos(linger.angle) * linger.distance
        const y = cy + Math.sin(linger.angle) * linger.distance * 0.8
        const size = linger.size * Math.sin(t * Math.PI)
        drawFourPointStar(front, x, y, size + 1.5, OUTLINE, 0.7)
        drawFourPointStar(front, x, y, size, YELLOW, 1)
      }
    }
  })
}
