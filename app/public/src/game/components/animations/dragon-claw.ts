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
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

const { FloatBetween } = Phaser.Math

// Timeline in ms from the cast; damage and Wound are applied at the cast.
const DURATION = 720
const GLOW_GROW = 110
const GLOW_FADE = [170, 230]
const CASTER_SPARK_COUNT = 5
const CASTER_SPARK_LIFE = 180
const CONTACT = 280
const STREAK_COUNT = 3
const STREAK_START = 230
const STREAK_GAP = 25
const STREAK_REVEAL = 70
const STREAK_HOLD = 100
const STREAK_THIN_END = 380
const STREAK_FADE_END = 440
const STREAK_WIDTH = 7
const STREAK_SPACING = 15
/** Lean of the streaks from vertical, toward the side away from the caster. */
const STREAK_LEAN = 0.6
/** Run-up before the body and follow-through past it, as fractions of half the cut. */
const STREAK_RUN_UP = 0.4
const STREAK_FOLLOW = 0.15
/** Share of the path, from the run-up, retracted behind the blade as it sweeps. */
const STREAK_TRAIL = 0.3
const STREAK_TRAIL_LAG = 15
/** Head of the path lit as a leading edge while the blade is still moving. */
const STREAK_EDGE = 0.18
/** Bigger claws with more AP, like ability sprites, within readable bounds. */
const AP_SCALE_MAX = 1.5
const FLASH = 90
const SHARD_COUNT = 6
const SHARD_LIFE = 250
const TINT_PEAK = 60
const TINT_END = 200
const TINT_ALPHA = 0.5

// Deep dragon blue, kept away from Ghost purples.
const WHITE = 0xffffff
const EDGE = 0xd8f0ff
const FLASH_GLOW = 0xb8e8ff
const CORE = 0x8a9cff
const CORE_DIM = 0x4a4ae0
const GLOW = 0x3a3ad8
const RIM = 0x1a1460
const CUT_LINE = 0x1c1a80
const TINT = 0xc8d8ff

type Point = { x: number; y: number }

type Streak = {
  start: number
  entry: Point
  control: Point
  exit: Point
  width: number
}

type Spark = {
  start: number
  life: number
  origin: Point
  angle: number
  reach: number
  length: number
}

function streakPoint(streak: Streak, t: number): Point {
  const u = 1 - t
  return {
    x:
      u * u * streak.entry.x +
      2 * u * t * streak.control.x +
      t * t * streak.exit.x,
    y:
      u * u * streak.entry.y +
      2 * u * t * streak.control.y +
      t * t * streak.exit.y
  }
}

/**
 * A claw blade sweeping in from above the body with a lit leading edge, its run-up
 * retracting behind it; the cut left behind thins to a dark navy line.
 */
function drawStreak(
  body: GameObjects.Graphics,
  light: GameObjects.Graphics,
  streak: Streak,
  t: number
) {
  const age = t - streak.start
  if (age < 0 || age >= STREAK_FADE_END) return
  const head = Phaser.Math.Easing.Cubic.Out(clamp01(age / STREAK_REVEAL))
  const tail =
    STREAK_TRAIL *
    Phaser.Math.Easing.Cubic.Out(
      clamp01((age - STREAK_TRAIL_LAG) / STREAK_REVEAL)
    )
  const moving = head < 1
  const thin = clamp01((age - STREAK_HOLD) / (STREAK_THIN_END - STREAK_HOLD))
  const width = streak.width * (1 - (1 - 1.5 / STREAK_WIDTH) * thin)
  const alpha =
    1 - clamp01((age - STREAK_THIN_END) / (STREAK_FADE_END - STREAK_THIN_END))
  const glow = interpolateColor(GLOW, CUT_LINE, thin)
  const core = interpolateColor(CORE, CORE_DIM, thin)
  const coreAlpha = alpha * (1 - thin) ** 2
  const segments = 18
  let previous = streakPoint(streak, tail)
  for (let i = 1; i <= segments; i++) {
    const f = tail + ((1 - tail) * i) / segments
    const from = f - (1 - tail) / segments
    if (from >= head) break
    const point = streakPoint(streak, Math.min(f, head))
    // Tapered over the whole cut, so a moving blade is thick at its head.
    const w =
      width *
      Math.sin(
        (Math.PI * ((from + Math.min(f, head)) / 2 - tail)) / (1 - tail)
      ) **
        0.6
    body.lineStyle(Math.max(1, w) + 2, RIM, alpha * (1 - thin))
    body.lineBetween(previous.x, previous.y, point.x, point.y)
    body.lineStyle(Math.max(1, w), glow, alpha)
    body.lineBetween(previous.x, previous.y, point.x, point.y)
    if (coreAlpha > 0) {
      body.lineStyle(Math.max(1, w * 0.55), core, coreAlpha)
      body.lineBetween(previous.x, previous.y, point.x, point.y)
      if (w > 3) {
        light.lineStyle(w * 0.25, EDGE, coreAlpha)
        light.lineBetween(previous.x, previous.y, point.x, point.y)
      }
    }
    if (moving && f > head - STREAK_EDGE) {
      light.lineStyle(Math.max(2, w * 0.7), EDGE, alpha)
      light.lineBetween(previous.x, previous.y, point.x, point.y)
    }
    previous = point
  }
}

function drawSpark(
  graphics: GameObjects.Graphics,
  spark: Spark,
  from: number,
  to: number,
  t: number,
  rim?: number,
  width = 3
) {
  const p = (t - spark.start) / spark.life
  if (p < 0 || p >= 1) return
  const travel = Phaser.Math.Easing.Quadratic.Out(p) * spark.reach
  const cos = Math.cos(spark.angle)
  const sin = Math.sin(spark.angle)
  const x = spark.origin.x + cos * travel
  const y = spark.origin.y + sin * travel
  const alpha = 1 - clamp01((p - 0.55) / 0.45)
  const length = spark.length * (1 - 0.5 * p)
  if (rim !== undefined) {
    graphics.lineStyle(width + 2, rim, alpha)
    graphics.lineBetween(
      x + cos,
      y + sin,
      x - cos * (length + 1),
      y - sin * (length + 1)
    )
  }
  graphics.lineStyle(width, interpolateColor(from, to, p), alpha)
  graphics.lineBetween(x, y, x - cos * length, y - sin * length)
}

/**
 * Dragon Claw: the caster's claw glows dragon blue, then three parallel claw streaks cut
 * down across the slashed unit with a pale cyan flash and blue shards, before
 * thinning to dark navy cut lines.
 */
export const dragonClawAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  ap,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const casterAnchors = getPokemonAnchors(
    caster,
    { x: casterCellX, y: casterCellY },
    50
  )

  const hasTarget = isBoardCell(targetX, targetY)
  const target = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const [targetCellX, targetCellY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [casterCellX, casterCellY]
  const targetAnchors = getPokemonAnchors(
    target,
    { x: targetCellX, y: targetCellY },
    50
  )

  let dir = { x: 1, y: 0 }
  const distance = Math.hypot(
    targetCellX - casterCellX,
    targetCellY - casterCellY
  )
  if (hasTarget && distance > 0) {
    dir = {
      x: (targetCellX - casterCellX) / distance,
      y: (targetCellY - casterCellY) / distance
    }
  }

  // Caster cue on the claw facing the target.
  const lowBody =
    casterAnchors.center + (casterAnchors.y - casterAnchors.center) * 0.5
  const claw = { x: casterAnchors.x + dir.x * 16, y: lowBody + dir.y * 8 }
  const aimAngle = Math.atan2(dir.y, dir.x)
  const casterSparks: Spark[] = Array.from(
    { length: CASTER_SPARK_COUNT },
    (_, i) => ({
      start: 40 + i * 30,
      life: CASTER_SPARK_LIFE,
      origin: claw,
      angle: aimAngle + FloatBetween(-1.2, 1.2),
      reach: FloatBetween(20, 32),
      length: 14
    })
  )

  const scale = Phaser.Math.Clamp(1 + (ap ?? 0) / 200, 1, AP_SCALE_MAX)

  // Streaks cut downward and away from the caster's side.
  const side = dir.x < -0.1 ? -1 : 1
  const along = {
    x: side * Math.sin(STREAK_LEAN),
    y: Math.cos(STREAK_LEAN)
  }
  const across = { x: along.y, y: -along.x }
  const length =
    Phaser.Math.Clamp(targetAnchors.y - targetAnchors.top + 30, 60, 84) * scale
  const mid = {
    x: targetAnchors.x,
    y: (targetAnchors.top + targetAnchors.y) / 2 + 2
  }
  const streaks: Streak[] = hasTarget
    ? Array.from({ length: STREAK_COUNT }, (_, k) => {
        const shift =
          (k - (STREAK_COUNT - 1) / 2) * STREAK_SPACING * scale +
          FloatBetween(-1, 1)
        const x = mid.x + across.x * shift
        const y = mid.y + across.y * shift
        const half = length / 2 + FloatBetween(-3, 3)
        const before = half * (1 + STREAK_RUN_UP)
        const after = half * (1 + STREAK_FOLLOW)
        const bow = 5 * scale
        // Path midpoint, offset so the bow peaks on the body.
        const shiftAlong = (before - after) / 2
        return {
          start: STREAK_START + k * STREAK_GAP,
          entry: { x: x - along.x * before, y: y - along.y * before },
          exit: { x: x + along.x * after, y: y + along.y * after },
          // Bowed like a swiping claw.
          control: {
            x: x + along.x * shiftAlong - across.x * bow,
            y: y + along.y * shiftAlong - across.y * bow
          },
          width: STREAK_WIDTH * scale
        }
      })
    : []

  const center = { x: targetAnchors.x, y: targetAnchors.center }
  const slashAngle = Math.atan2(along.y, along.x)
  const shards: Spark[] = hasTarget
    ? Array.from({ length: SHARD_COUNT }, (_, i) => {
        // Most fly on in the cut's direction, a few kick back against it.
        const forward = i < 4
        return {
          start: CONTACT + 20 + FloatBetween(0, 30),
          life: SHARD_LIFE,
          origin: center,
          angle: slashAngle + (forward ? 0 : Math.PI) + FloatBetween(-0.8, 0.8),
          reach:
            (forward ? FloatBetween(34, 50) : FloatBetween(22, 32)) * scale,
          length: (forward ? 16 : 12) * scale
        }
      })
    : []

  const tint = target ? addPokemonTintOverlay(scene, target, TINT) : undefined

  const [body, light] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: DURATION,
    delay,
    companions: [tint],
    onUpdate: (t) => {
      drawTint(t)
      drawGlow(t)
      for (const spark of casterSparks) {
        drawSpark(body, spark, CORE, GLOW, t)
      }
      for (const streak of streaks) drawStreak(body, light, streak, t)
      if (hasTarget) drawFlash(t)
      for (const shard of shards) {
        drawSpark(body, shard, CORE, GLOW, t, RIM, 4)
      }
    }
  })
  light.setBlendMode(Phaser.BlendModes.ADD)

  function drawGlow(t: number) {
    const grow = Phaser.Math.Easing.Back.Out(clamp01(t / GLOW_GROW))
    const alpha =
      1 - clamp01((t - GLOW_FADE[0]) / (GLOW_FADE[1] - GLOW_FADE[0]))
    if (grow <= 0 || alpha <= 0) return
    const r = 6 * grow * (1 + 0.12 * Math.sin(t / 30))
    body.fillStyle(RIM, alpha).fillCircle(claw.x, claw.y, r + 1.5)
    body.fillStyle(GLOW, alpha).fillCircle(claw.x, claw.y, r)
    light.fillStyle(WHITE, alpha).fillCircle(claw.x, claw.y, r * 0.5)
  }

  function drawFlash(t: number) {
    const p = (t - CONTACT) / FLASH
    if (p < 0 || p >= 1) return
    const alpha = Math.sin(Math.PI * p)
    const size = (13 + 8 * p) * scale
    drawFourPointStar(light, center.x, center.y, size, FLASH_GLOW, 0.8 * alpha)
    drawFourPointStar(light, center.x, center.y, size * 0.47, WHITE, alpha)
  }

  function drawTint(t: number) {
    if (!target) return
    const age = t - CONTACT
    const alpha =
      age < 0
        ? 0
        : age < TINT_PEAK
          ? age / TINT_PEAK
          : 1 - clamp01((age - TINT_PEAK) / (TINT_END - TINT_PEAK))
    syncPokemonTintOverlay(
      tint,
      target.sprite,
      TINT_ALPHA * alpha * target.sprite.alpha
    )
  }
}
