import Phaser, { type GameObjects } from "phaser"
import { type Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import type PokemonSprite from "../pokemon-sprite"
import {
  clamp01,
  getFlashLevel,
  getPokemonAnchors,
  getQuadraticBezierPoint,
  syncPokemonTintOverlay
} from "./helpers"

// Shared by the Sacred Sword animations: the marks left on an enemy by a blade (a
// cut, the burst and the shards of its contact, and a flash, with ages in ms from
// the contact), the caster's forehead, and the light flowing back into the caster.

const { FloatBetween } = Phaser.Math
const { Easing } = Phaser.Math

const CUT_REVEAL = 65
const CUT_HOLD = 110
const CUT_THIN_END = 330
const CUT_FADE_END = 420
const BURST_LIFE = 170
const SHARD_LIFE = 260
const TINT_PEAK = 60
const TINT_END = 280

export type Point = { x: number; y: number }

export const vector = (x: number, y: number) => new Phaser.Math.Vector2(x, y)

export type Cut = {
  center: Point
  angle: number
  length: number
  /** Side toward which the cut bows as it lingers. */
  bow: number
}

type CutStyle = {
  /** Widest part of the cut before it thins out. */
  width: number
  rim: number
  /** From the edges of the cut to its core. */
  colors: readonly [edge: number, middle: number, core: number]
  /** Color of the arc it thins out into, the middle one by default. */
  arc?: number
}

/** A cut revealed from end to end, which thins out into a pale arc. */
export function drawCut(
  graphics: GameObjects.Graphics,
  cut: Cut,
  age: number,
  { width: fullWidth, rim, colors, arc: arcColor = colors[1] }: CutStyle
) {
  if (age < 0 || age >= CUT_FADE_END) return
  const head = Easing.Cubic.Out(clamp01(age / CUT_REVEAL))
  const thin = clamp01((age - CUT_HOLD) / (CUT_THIN_END - CUT_HOLD))
  const alpha =
    1 - clamp01((age - CUT_THIN_END) / (CUT_FADE_END - CUT_THIN_END))
  const width = fullWidth * (1 - 0.8 * Easing.Cubic.Out(thin))
  const bow = cut.bow * (4 + 14 * Easing.Quadratic.Out(clamp01(age / 330)))
  const cos = Math.cos(cut.angle)
  const sin = Math.sin(cut.angle)
  const steps = 16
  const layer = (color: number, share: number, grow: number) => {
    const left: Phaser.Math.Vector2[] = []
    const right: Phaser.Math.Vector2[] = []
    for (let i = 0; i <= steps; i++) {
      const f = (i / steps) * head
      const along = (f - 0.5) * cut.length
      const arch = Math.sin(Math.PI * f)
      const half = (width * share * arch ** 0.7) / 2 + grow
      const across = bow * (arch - 0.5)
      const x = cut.center.x + cos * along - sin * across
      const y = cut.center.y + sin * along + cos * across
      left.push(vector(x - sin * half, y + cos * half))
      right.push(vector(x + sin * half, y - cos * half))
    }
    graphics
      .fillStyle(color, alpha)
      .fillPoints([...left, ...right.reverse()], true)
  }
  if (thin < 1) layer(rim, 1, 1.5 * (1 - thin))
  layer(thin > 0.5 ? arcColor : colors[0], 1, 0)
  if (width > 3) {
    layer(colors[1], 0.66, 0)
    layer(colors[2], 0.32, 0)
  }
}

export type Burst = {
  center: Point
  radius: number
  rays: { angle: number; length: number }[]
}

/** `angle` is the direction toward which the longest spikes are thrown. */
export function createBurst(
  center: Point,
  radius: number,
  angle: number
): Burst {
  const count = 9
  return {
    center,
    radius,
    rays: Array.from({ length: count }, (_, i) => {
      const ray = ((i + FloatBetween(-0.25, 0.25)) / count) * Math.PI * 2
      return {
        angle: angle + ray,
        length:
          (i % 2 ? FloatBetween(0.6, 0.75) : FloatBetween(0.9, 1.05)) *
          (1 + 0.3 * Math.cos(ray))
      }
    })
  }
}

/** Uneven star of the contact: grows, holds, then closes on itself. */
export function drawBurst(
  graphics: GameObjects.Graphics,
  burst: Burst,
  age: number,
  colors: readonly [edge: number, middle: number, core: number]
) {
  if (age < 0 || age >= BURST_LIFE) return
  const size =
    burst.radius *
    (0.45 + 0.55 * Easing.Back.Out(clamp01(age / 50))) *
    (1 - Easing.Cubic.In(clamp01((age - 90) / (BURST_LIFE - 90))))
  const layer = (color: number, scale: number) => {
    const points = burst.rays.flatMap((ray, i) => {
      const next = burst.rays[(i + 1) % burst.rays.length].angle
      const between =
        ray.angle + Phaser.Math.Angle.Normalize(next - ray.angle) / 2
      return [
        vector(
          burst.center.x + Math.cos(ray.angle) * size * ray.length * scale,
          burst.center.y + Math.sin(ray.angle) * size * ray.length * scale
        ),
        vector(
          burst.center.x + Math.cos(between) * size * 0.4 * scale,
          burst.center.y + Math.sin(between) * size * 0.4 * scale
        )
      ]
    })
    graphics.fillStyle(color, 1).fillPoints(points, true)
  }
  layer(colors[0], 1)
  layer(colors[1], 0.78)
  layer(colors[2], 0.5)
}

type SplinterColors = readonly [rim: number, fill: number, core: number]

/** Pointed splinter of light centered on (x, y). */
export function drawSplinter(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  colors: SplinterColors
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const layer = (color: number, along: number, across: number) =>
    graphics
      .fillStyle(color, 1)
      .fillPoints(
        [
          vector(x + cos * along, y + sin * along),
          vector(x - sin * across, y + cos * across),
          vector(x - cos * along, y - sin * along),
          vector(x + sin * across, y - cos * across)
        ],
        true
      )
  layer(colors[0], length / 2 + 2, width / 2 + 1.5)
  layer(colors[1], length / 2, width / 2)
  layer(colors[2], length * 0.32, width * 0.25)
}

export type Shard = {
  delay: number
  center: Point
  angle: number
  reach: number
  length: number
  colors: SplinterColors
}

/** `angle` is the way the blade goes; one shard in three takes the `accent` colors. */
export function createShards(
  center: Point,
  angle: number,
  count: number,
  scale: number,
  colors: SplinterColors,
  accent: SplinterColors
): Shard[] {
  return Array.from({ length: count }, (_, i) => {
    // Most fly on with the blade, a few kick back.
    const forward = i % 4 !== 3
    return {
      delay: FloatBetween(30, 60),
      center,
      angle: angle + (forward ? 0 : Math.PI) + FloatBetween(-0.9, 0.9),
      reach: (forward ? FloatBetween(34, 48) : FloatBetween(24, 34)) * scale,
      length: (forward ? 13 : 10) * scale,
      colors: i % 3 === 1 ? accent : colors
    }
  })
}

/** Splinter thrown by a contact, shrinking as it flies. */
export function drawShard(
  graphics: GameObjects.Graphics,
  shard: Shard,
  age: number
) {
  const p = (age - shard.delay) / SHARD_LIFE
  if (p < 0 || p >= 1) return
  const travel = 8 + (shard.reach - 8) * Easing.Quadratic.Out(p)
  const shrink = 1 - Easing.Cubic.In(p)
  drawSplinter(
    graphics,
    shard.center.x + Math.cos(shard.angle) * travel,
    shard.center.y + Math.sin(shard.angle) * travel,
    shard.angle,
    shard.length * shrink,
    6 * shrink,
    shard.colors
  )
}

/** Brief flash of an enemy from the moment it is cut, on its tint overlay. */
export function syncCutTint(
  overlay: GameObjects.Sprite | undefined,
  target: PokemonSprite | undefined,
  age: number
) {
  if (!target?.active) return
  const level = getFlashLevel(age, TINT_PEAK, TINT_END)
  syncPokemonTintOverlay(
    overlay,
    target.sprite,
    0.55 * level * target.sprite.alpha
  )
}

/** Where the caster's forehead is on its sprite. */
type Forehead = {
  pkm: Pkm
  /**
   * From the center of the frame in source pixels: facing down, down-right, right,
   * up-right and up (the other facings are mirrored), then for each pose.
   */
  points: readonly (readonly (readonly [number, number])[])[]
  /** Pose of a frame of an animation. */
  getPose: (animation: string, frame: number) => number
}

/** World position of the caster's forehead; the top of the body for another Pokemon. */
export function getForehead(
  pokemon: PokemonSprite | undefined,
  { pkm, points, getPose }: Forehead,
  fallback: Point,
  aim: Point
): Point {
  const sprite = pokemon?.active ? pokemon.sprite : undefined
  if (sprite?.active && sprite.texture.key === PkmIndex[pkm]) {
    const match = /\/(\w+)\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
    if (match) {
      const direction = Number(match[2])
      const mirrored = direction > 4
      const pose = getPose(match[1], Number(match[3]))
      const [x, y] = points[mirrored ? 8 - direction : direction][pose]
      const point = sprite
        .getWorldTransformMatrix()
        .transformPoint(mirrored ? -x : x, y)
      return { x: point.x, y: point.y }
    }
  }
  const anchors = getPokemonAnchors(pokemon, fallback)
  return { x: anchors.x + aim.x * 12, y: anchors.top + 10 }
}

/** Splinter of light flowing along a curve into the caster, `p` in [0, 1[ on its way. */
export function drawReturningSplinter(
  graphics: GameObjects.Graphics,
  start: Point,
  end: Point,
  /** Sideways offset of the curve. */
  sway: number,
  p: number,
  colors: SplinterColors,
  size = 1
) {
  if (p < 0 || p >= 1) return
  const dx = end.x - start.x
  const dy = end.y - start.y
  const length = Math.hypot(dx, dy) || 1
  const path = {
    start,
    control: {
      x: start.x + dx * 0.4 - (dy / length) * sway,
      y: start.y + dy * 0.4 + (dx / length) * sway - 12
    },
    end
  }
  const u = Easing.Quadratic.In(p)
  const point = getQuadraticBezierPoint(path, u)
  const next = getQuadraticBezierPoint(path, Math.min(1, u + 0.05))
  const scale = size * clamp01(p / 0.2) * (1 - 0.35 * p)
  drawSplinter(
    graphics,
    point.x,
    point.y,
    Math.atan2(next.y - point.y, next.x - point.x),
    24 * scale,
    11 * scale,
    colors
  )
}

/** Glow in [0, 1] of a caster at `t`: lit up by each arrival, then fading over `fade` ms. */
export function getArrivalGlow(
  arrivals: readonly number[],
  t: number,
  fade: number
) {
  return arrivals.reduce((level, at) => {
    const age = t - at
    if (age < -30) return level
    return Math.max(
      level,
      age < 0 ? 1 + age / 30 : 1 - Easing.Quadratic.In(clamp01(age / fade))
    )
  }, 0)
}
