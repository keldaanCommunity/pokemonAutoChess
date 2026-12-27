import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast. The server hits the target after
// `reverbDelay`, then each reverberation wave hits at once on its event.
const CONTACT = AbilityConfigs[Ability.DRAGON_PULSE].reverbDelay
const LAUNCH = 170
const CHARGE_FADE_IN = 40
const ORB_RADIUS = [3, 9]
const ORB_STRETCH = 1.35
const WAKE_LENGTH = 40
const CHARGE_RING_START = 30
const CHARGE_RING_RADIUS = [26, 10]
const LAUNCH_FLASH_END = 90
// Shockwave crescents left along the path, as fractions of the flight.
const SHOCK_RINGS = [0.15, 0.45, 0.75]
const SHOCK_DURATION = 220
const SHOCK_RADIUS = [14, 36]
const SHOCK_SQUASH = 0.42

const FLASH_END = 60
const BURST_SPIKES = 12
const BURST_RADIUS = [12, 40]
// Spikes are longer in the direction of travel and shorter behind.
const BURST_FORWARD = 0.4
const BURST_GROW = 50
const BURST_HOLD = 90
const BURST_END = 180
const TINT_PEAK = 60
const TINT_END = 280
const TINT_ALPHA = 0.65
const LUNAR_RADIUS = [0.3 * CELL_WIDTH, 1.25 * CELL_WIDTH]
const LUNAR_GROW = 320
const LUNAR_FADE = 200
const LUNAR_END = 460
const LUNAR_SEGMENTS = 40

const FIRE_RING = 0.44 * CELL_WIDTH
const FIRE_TIPS = 9
const FIRE_HEIGHT = 30
const FIRE_EMBERS = 8
const FIRE_LIFE = 460
// Share of the fire left when its band splits into separate tongues.
const FIRE_SPLIT = 0.85

const BOLT_TRAVEL = 110
const BOLT_RADIUS = 6
const BOLT_WAKE = 26
// Wave 2 often stacks several hits on one unit at once.
const REVERB_TINT_ALPHA: Record<number, number> = { 1: 0.5, 2: 0.35 }
const REVERB_TINT_MAX = 0.7
const REVERB_SCALE: Record<number, number> = { 1: 0.85, 2: 0.75 }
// Hits landing on one unit within this window share one fire ring and tint,
// raised by REVERB_HIT_BOOST per extra hit, up to REVERB_MAX_BOOST.
const MERGE_WINDOW = 100
const REVERB_HIT_BOOST = 0.15
const REVERB_MAX_BOOST = 1.5

const CAST_DURATION = CONTACT + Math.max(LUNAR_END, FIRE_LIFE) + 20
export const DRAGON_PULSE_REVERB_DURATION = BOLT_TRAVEL + FIRE_LIFE + 20

// Palette of the former Dragon Pulse sprite: Infernum's blue.
const WHITE = 0xf8f8f8
const PALE = 0xd0f8f8
const LIGHT = 0x78e0f0
const CYAN = 0x38c0e8
const CERULEAN = 0x00a8d8
const TEAL = 0x008098

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/**
 * Mouth of the Drampa line in each RearUp frame, in source pixels: one list
 * per sprite direction (the `Anim/<d>/` of the frame name) holding x then y
 * for each frame in turn. Read from the tongue's pixels, or from the eyes
 * while the mouth is closed; facing away (directions 3 to 5) it is the top of
 * the head. Other animations use the first frame, the head at rest.
 */
const MOUTHS: Record<string, readonly (readonly number[])[]> = {
  [PkmIndex[Pkm.DRAMPA]]: [
    [
      31, 53, 31, 57, 30, 24, 31, 24, 30, 24, 31, 24, 30, 24, 31, 24, 30, 24,
      31, 24, 31, 52
    ],
    [
      53, 48, 53, 52, 53, 25, 52, 25, 53, 25, 52, 25, 53, 25, 52, 25, 53, 25,
      52, 25, 52, 47
    ],
    [
      51, 43, 59, 47, 52, 27, 53, 27, 52, 27, 53, 27, 52, 27, 53, 27, 52, 27,
      53, 27, 50, 42
    ],
    [
      47, 39, 53, 45, 54, 21, 55, 21, 54, 21, 55, 21, 54, 21, 55, 21, 54, 21,
      55, 21, 47, 38
    ],
    [
      31, 31, 31, 31, 31, 12, 31, 12, 31, 12, 31, 12, 31, 12, 31, 12, 31, 12,
      31, 12, 31, 31
    ],
    [
      17, 39, 11, 45, 9, 21, 8, 21, 9, 21, 8, 21, 9, 21, 8, 21, 9, 21, 8, 21,
      17, 38
    ],
    [
      12, 43, 5, 47, 11, 27, 10, 27, 11, 27, 10, 27, 11, 27, 10, 27, 11, 27, 10,
      27, 13, 42
    ],
    [
      10, 48, 10, 52, 11, 25, 12, 25, 11, 25, 12, 25, 11, 25, 12, 25, 11, 25,
      12, 25, 11, 47
    ]
  ],
  [PkmIndex[Pkm.MEGA_DRAMPA]]: [
    [
      40, 39, 40, 40, 40, 41, 40, 40, 40, 40, 40, 37, 39, 36, 40, 36, 39, 36,
      40, 36, 39, 36, 40, 37, 40, 37
    ],
    [
      58, 33, 59, 34, 60, 35, 57, 30, 58, 29, 57, 27, 56, 28, 57, 27, 56, 28,
      57, 27, 56, 28, 56, 28, 58, 34
    ],
    [
      60, 32, 61, 32, 62, 32, 57, 27, 56, 27, 55, 25, 55, 24, 55, 25, 55, 24,
      55, 25, 55, 24, 55, 26, 58, 31
    ],
    [
      54, 25, 55, 24, 56, 23, 51, 21, 51, 21, 50, 20, 49, 19, 50, 20, 49, 19,
      50, 20, 49, 19, 50, 21, 52, 22
    ],
    [
      39, 17, 39, 16, 39, 15, 39, 11, 39, 11, 39, 10, 39, 10, 39, 10, 39, 10,
      39, 10, 39, 10, 39, 11, 39, 16
    ],
    [
      25, 25, 24, 24, 23, 23, 28, 21, 28, 21, 29, 20, 30, 19, 29, 20, 30, 19,
      29, 20, 30, 19, 29, 21, 27, 22
    ],
    [
      19, 32, 18, 32, 17, 32, 22, 27, 23, 27, 24, 25, 24, 24, 24, 25, 24, 24,
      24, 25, 24, 24, 24, 26, 21, 31
    ],
    [
      21, 33, 20, 34, 19, 35, 23, 30, 22, 29, 23, 27, 24, 28, 23, 27, 24, 28,
      23, 27, 24, 28, 24, 28, 21, 34
    ]
  ]
}

/** World position of the caster's mouth, if its sprite is a known one. */
function getMouthPoint(pokemon: PokemonSprite | undefined) {
  const sprite = pokemon?.sprite
  if (!sprite?.active) return undefined
  const match = /\/(\w+)\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
  const points = match
    ? MOUTHS[sprite.texture.key]?.[Number(match[2])]
    : undefined
  if (!match || !points) return undefined
  const frame = match[1] === "RearUp" ? Number(match[3]) : 0
  const index = frame * 2 < points.length ? frame * 2 : 0
  return sprite
    .getWorldTransformMatrix()
    .transformPoint(
      points[index] + 0.5 - sprite.displayOriginX,
      points[index + 1] + 0.5 - sprite.displayOriginY
    )
}

/** Point a projectile hits on a Pokemon: the lower half of its body. */
function getBodyPoint(anchors: ReturnType<typeof getPokemonAnchors>) {
  return { x: anchors.x, y: (anchors.y + anchors.center) / 2 }
}

function vector(x: number, y: number) {
  return new Phaser.Math.Vector2(x, y)
}

/** Ellipse point in a frame whose first axis follows `dir`. */
function axisPoint(
  center: Point,
  dir: Point,
  along: number,
  across: number,
  angle: number
) {
  const la = Math.cos(angle) * along
  const ln = Math.sin(angle) * across
  return vector(
    center.x + dir.x * la - dir.y * ln,
    center.y + dir.y * la + dir.x * ln
  )
}

/** Glowing orb stretched along `dir`: teal rim, cyan body, white core. */
function drawOrb(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  stretch: number,
  dir: Point,
  alpha: number
) {
  const ellipse = (along: number, across: number) =>
    Array.from({ length: 18 }, (_, index) =>
      axisPoint(center, dir, along, across, (index / 18) * Math.PI * 2)
    )
  graphics.fillStyle(CERULEAN, alpha * 0.3)
  graphics.fillCircle(center.x, center.y, radius * 1.7)
  graphics.fillStyle(TEAL, alpha)
  graphics.fillPoints(ellipse(radius * stretch + 2, radius + 2), true)
  graphics.fillStyle(CYAN, alpha)
  graphics.fillPoints(ellipse(radius * stretch, radius), true)
  graphics.fillStyle(LIGHT, alpha)
  graphics.fillPoints(ellipse(radius * stretch * 0.72, radius * 0.72), true)
  // The core leans slightly forward, toward the direction of travel.
  const lead = radius * (stretch - 1) * 0.6
  graphics.fillStyle(WHITE, alpha)
  graphics.fillCircle(
    center.x + dir.x * lead,
    center.y + dir.y * lead,
    radius * 0.42
  )
}

/** Tapered cyan wake behind a moving orb, `length` px long. */
function drawWake(
  graphics: GameObjects.Graphics,
  head: Point,
  dir: Point,
  halfWidth: number,
  length: number,
  alpha: number
) {
  if (length < 2) return
  const tail = vector(head.x - dir.x * length, head.y - dir.y * length)
  const side = (width: number, sign: number) =>
    vector(head.x - dir.y * width * sign, head.y + dir.x * width * sign)
  graphics.fillStyle(CYAN, alpha * 0.55)
  graphics.fillPoints([side(halfWidth, 1), tail, side(halfWidth, -1)], true)
  graphics.fillStyle(LIGHT, alpha * 0.85)
  graphics.fillPoints(
    [side(halfWidth * 0.5, 1), tail, side(halfWidth * 0.5, -1)],
    true
  )
}

/**
 * Partial ring flattened along `dir`, stroked from `start` over `span`
 * radians: a teal underlay with a light line on top.
 */
function drawRingArc(
  graphics: GameObjects.Graphics,
  center: Point,
  dir: Point,
  radius: number,
  squash: number,
  start: number,
  span: number,
  width: number,
  alpha: number
) {
  const steps = 16
  const points = Array.from({ length: steps + 1 }, (_, index) =>
    axisPoint(
      center,
      dir,
      radius * squash,
      radius,
      start + (index / steps) * span
    )
  )
  for (let i = 0; i < steps; i++) {
    // Thickest in the middle of the arc, tapered at both ends.
    const taper = 0.45 + 0.55 * Math.sin((Math.PI * (i + 0.5)) / steps)
    graphics.lineStyle((width + 2) * taper, TEAL, alpha * alpha)
    graphics.lineBetween(
      points[i].x,
      points[i].y,
      points[i + 1].x,
      points[i + 1].y
    )
  }
  for (let i = 0; i < steps; i++) {
    const taper = 0.45 + 0.55 * Math.sin((Math.PI * (i + 0.5)) / steps)
    graphics.lineStyle(width * taper, LIGHT, alpha)
    graphics.lineBetween(
      points[i].x,
      points[i].y,
      points[i + 1].x,
      points[i + 1].y
    )
  }
}

/** Four-point star: long arms on the screen axes, white over cyan. */
function drawFourStar(
  graphics: GameObjects.Graphics,
  center: Point,
  reach: number,
  alpha: number
) {
  const star = (arm: number, waist: number) =>
    Array.from({ length: 8 }, (_, index) => {
      const angle = (index / 8) * Math.PI * 2 - Math.PI / 2
      const radius = index % 2 === 0 ? arm : waist
      return vector(
        center.x + Math.cos(angle) * radius,
        center.y + Math.sin(angle) * radius
      )
    })
  graphics.fillStyle(CYAN, alpha * 0.8)
  graphics.fillPoints(star(reach + 3, 5), true)
  graphics.fillStyle(WHITE, alpha)
  graphics.fillPoints(star(reach, 3), true)
}

type FireTip = {
  height: number
  phase: number
  // Share of the split phase still to come when this tongue goes out.
  out: number
}

type FireRing = {
  // One tip per sample, half the ring behind the Pokemon, half in front.
  back: FireTip[]
  front: FireTip[]
  height: number
  embers: { angle: number; drift: number; size: number; start: number }[]
}

function createFireRing(scale: number): FireRing {
  const tips = () =>
    Array.from({ length: FIRE_TIPS + 1 }, () => ({
      height: random(0.45, 1),
      phase: random(0, Math.PI * 2),
      out: random(0, 0.7)
    }))
  return {
    back: tips(),
    front: tips(),
    height: FIRE_HEIGHT * scale,
    embers: Array.from({ length: FIRE_EMBERS }, () => ({
      angle: random(0, Math.PI * 2),
      drift: random(-6, 6),
      size: Math.max(4, Math.round(6 * scale)),
      // Some leave as the fire stands, the rest as it breaks up.
      start: random(0.25, 0.7)
    }))
  }
}

/**
 * Infernum fire: a ring of blue flames bursting from a ground point, one
 * connected band per half whose top edge is jagged with flickering tips,
 * white-hot at the base and cyan at the tips. The back half burns behind the
 * Pokemon, the lower front half over it; a few embers rise and go out.
 * As it dies the band splits into tongues that thin out and go out one by
 * one while the valleys and the outline sink, so no ring is left on the
 * ground.
 */
function drawFireRing(
  front: GameObjects.Graphics,
  back: GameObjects.Graphics,
  center: Point,
  radius: number,
  ring: FireRing,
  local: number,
  boost = 1
) {
  const t = local / FIRE_LIFE
  if (t < 0 || t > 1) return
  const rise = Phaser.Math.Easing.Quadratic.Out(clamp01(t / 0.25))
  const decay = clamp01((t - 0.45) / 0.55)
  const spread = 0.8 + 0.2 * Phaser.Math.Easing.Cubic.Out(clamp01(t / 0.35))
  const rx = radius * spread
  const ry = rx * GROUND_EFFECT_HEIGHT_RATIO
  const envelope = (decayed: number) => 1 - decayed * 0.85
  const height = ring.height * boost * rise * envelope(decay)
  const alpha = 1 - decay * decay
  const whole = 1 - decay
  if (height < 1) return

  const half = (
    graphics: GameObjects.Graphics,
    tips: FireTip[],
    startAngle: number,
    heightScale: number,
    opacity: number
  ) => {
    const ground = (angle: number) => ({
      x: center.x + Math.cos(angle) * rx,
      y: center.y + Math.sin(angle) * ry
    })
    const tipAngle = (index: number) =>
      startAngle + (index / FIRE_TIPS) * Math.PI
    const tipPoint = (index: number, grow: number, extra: number) => {
      const tip = tips[index]
      const angle = tipAngle(index)
      const point = ground(angle)
      // Tips lean sideways, never at the ends where samples bunch up.
      const sway =
        3 * Math.abs(Math.sin(angle)) * Math.sin(local * 0.02 + tip.phase)
      const flicker = 1 + 0.2 * Math.sin(local * 0.05 + tip.phase)
      return vector(
        point.x + sway,
        point.y - (height * heightScale * tip.height * flicker * grow + extra)
      )
    }
    const valleyHeight = (grow: number, extra: number) =>
      height * heightScale * 0.3 * grow * whole + extra * 0.5
    const baseOffset = (extra: number) => (1 + extra * 0.5) * whole

    // While the fire stands: one band, tips and valleys along its top.
    const band = (grow: number, extra: number) => {
      const base: Phaser.Math.Vector2[] = []
      const top: Phaser.Math.Vector2[] = []
      tips.forEach((_, index) => {
        const point = ground(tipAngle(index))
        base.push(vector(point.x, point.y + baseOffset(extra)))
        top.push(tipPoint(index, grow, extra))
        if (index < FIRE_TIPS) {
          const valley = ground(tipAngle(index + 0.5))
          top.push(vector(valley.x, valley.y - valleyHeight(grow, extra)))
        }
      })
      return [base.concat(top.reverse())]
    }
    // As it dies: one tongue per tip, each thinning and sinking until it goes
    // out at its own time. At full life they tile the band exactly, so the
    // switch does not show.
    const remaining = clamp01(whole / FIRE_SPLIT)
    const tongues = (grow: number, extra: number) =>
      tips.flatMap((tip, index) => {
        const life = clamp01((remaining - tip.out) / (1 - tip.out))
        if (life <= 0) return []
        const lift = grow * (0.5 + 0.5 * life)
        const side = (offset: number) => {
          const angle = Phaser.Math.Clamp(
            tipAngle(index + offset * life),
            startAngle,
            startAngle + Math.PI
          )
          return ground(angle)
        }
        const left = side(-0.5)
        const right = side(0.5)
        return [
          [
            vector(left.x, left.y + baseOffset(extra)),
            vector(left.x, left.y - valleyHeight(lift, extra)),
            tipPoint(index, lift, extra),
            vector(right.x, right.y - valleyHeight(lift, extra)),
            vector(right.x, right.y + baseOffset(extra))
          ]
        ]
      })
    const shapes = (grow: number, extra: number) =>
      whole > FIRE_SPLIT ? band(grow, extra) : tongues(grow, extra)
    const layer = (color: number, fill: number, grow: number, extra = 0) => {
      graphics.fillStyle(color, fill)
      for (const shape of shapes(grow, extra)) graphics.fillPoints(shape, true)
    }
    layer(TEAL, opacity * opacity, 1, 3 * whole)
    layer(CYAN, opacity, 1)
    layer(LIGHT, opacity, 0.62)
    layer(PALE, opacity, 0.32)
  }
  half(back, ring.back, Math.PI, 1, alpha)
  half(front, ring.front, 0, 0.65, alpha * 0.85)

  for (const ember of ring.embers) {
    const climb = clamp01((t - ember.start) / (1 - ember.start))
    if (climb <= 0 || climb >= 1) continue
    const graphics = Math.sin(ember.angle) < 0 ? back : front
    const size = ember.size * (1 - climb * 0.5)
    const x = center.x + Math.cos(ember.angle) * rx + ember.drift * climb
    // Leaves from the flame's height at the time it breaks off.
    const release = envelope(clamp01((ember.start - 0.45) / 0.55))
    const y =
      center.y +
      Math.sin(ember.angle) * ry -
      ring.height * boost * release * 0.8 -
      26 * Phaser.Math.Easing.Quadratic.Out(climb)
    const opacity = 1 - climb * climb
    graphics.fillStyle(TEAL, opacity * opacity)
    graphics.fillRect(x - size / 2 - 1, y - size / 2 - 1, size + 2, size + 2)
    graphics.fillStyle(LIGHT, opacity)
    graphics.fillRect(x - size / 2, y - size / 2, size, size)
  }
}

/** Tint of a hit Pokemon: white at once, then light cyan. */
function syncHitTint(
  overlay: GameObjects.Sprite | undefined,
  pokemon: PokemonSprite | undefined,
  local: number,
  peak: number
) {
  const strength =
    local < 0
      ? 0
      : local < TINT_PEAK
        ? local / TINT_PEAK
        : 1 - clamp01((local - TINT_PEAK) / (TINT_END - TINT_PEAK))
  overlay?.setTint(interpolateColor(WHITE, LIGHT, clamp01(local / 100)))
  syncPokemonTintOverlay(overlay, pokemon?.sprite, strength * peak)
}

/**
 * Pale crescent ring on the ground, thicker on the side away from the
 * caster: Alune's moonlight smiting the area.
 */
function drawLunarRing(
  graphics: GameObjects.Graphics,
  center: Point,
  dir: Point,
  local: number
) {
  if (local < 0 || local > LUNAR_END) return
  const grow = Phaser.Math.Easing.Cubic.Out(clamp01(local / LUNAR_GROW))
  const fade = clamp01((local - LUNAR_FADE) / (LUNAR_END - LUNAR_FADE))
  const radius = Phaser.Math.Linear(LUNAR_RADIUS[0], LUNAR_RADIUS[1], grow)
  // Thin the crescent out rather than fading it.
  const thickness = radius * 0.12 * (1 - fade)
  if (thickness < 0.5) return
  const ground = { x: dir.x, y: dir.y * GROUND_EFFECT_HEIGHT_RATIO }
  const inner = {
    x: center.x - ground.x * thickness * 0.5,
    y: center.y - ground.y * thickness * 0.5
  }
  const innerRadius = radius - thickness * 0.75
  const outerPoint = (angle: number) =>
    vector(
      center.x + Math.cos(angle) * radius,
      center.y + Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO
    )
  const innerPoint = (angle: number) =>
    vector(
      inner.x + Math.cos(angle) * innerRadius,
      inner.y + Math.sin(angle) * innerRadius * GROUND_EFFECT_HEIGHT_RATIO
    )
  const alpha = 1 - fade * fade
  graphics.fillStyle(PALE, alpha * 0.9)
  for (let i = 0; i < LUNAR_SEGMENTS; i++) {
    const a0 = (i / LUNAR_SEGMENTS) * Math.PI * 2
    const a1 = ((i + 1) / LUNAR_SEGMENTS) * Math.PI * 2
    graphics.fillPoints(
      [outerPoint(a0), outerPoint(a1), innerPoint(a1), innerPoint(a0)],
      true
    )
  }
  graphics.lineStyle(2, WHITE, alpha)
  graphics.strokeEllipse(
    center.x,
    center.y,
    radius * 2,
    radius * 2 * GROUND_EFFECT_HEIGHT_RATIO
  )
  graphics.lineStyle(2, CYAN, alpha * 0.8)
  graphics.strokeEllipse(
    inner.x,
    inner.y,
    innerRadius * 2,
    innerRadius * 2 * GROUND_EFFECT_HEIGHT_RATIO
  )
}

/** Spiky white and cyan starburst thrown forward along `dir`. */
function drawStarburst(
  graphics: GameObjects.Graphics,
  center: Point,
  dir: Point,
  spikes: readonly number[],
  turn: number,
  local: number
) {
  if (local < 0 || local > BURST_END) return
  const grow = 1 - (1 - clamp01(local / BURST_GROW)) ** 3
  const fade = clamp01((local - BURST_HOLD) / (BURST_END - BURST_HOLD))
  const radius =
    Phaser.Math.Linear(BURST_RADIUS[0], BURST_RADIUS[1], grow) *
    (1 - fade * 0.3)
  const travel = Math.atan2(dir.y, dir.x)
  const star = (scale: number) =>
    spikes.flatMap((reach, index) => {
      const a = turn + (index / spikes.length) * Math.PI * 2
      const a2 = a + Math.PI / spikes.length
      const bias = (angle: number) =>
        1 + BURST_FORWARD * Math.cos(angle - travel)
      return [
        vector(
          center.x + Math.cos(a) * radius * reach * bias(a) * scale,
          center.y + Math.sin(a) * radius * reach * bias(a) * scale
        ),
        vector(
          center.x + Math.cos(a2) * radius * 0.3 * bias(a2) * scale,
          center.y + Math.sin(a2) * radius * 0.3 * bias(a2) * scale
        )
      ]
    })
  const alpha = 1 - fade
  const outer = star(1)
  graphics.fillStyle(LIGHT, alpha * 0.9)
  graphics.fillPoints(outer, true)
  graphics.lineStyle(2, TEAL, alpha * alpha)
  graphics.strokePoints(outer, true)
  graphics.fillStyle(WHITE, alpha)
  graphics.fillPoints(star(0.5), true)
}

/** Brief white flash where a hit lands. */
function drawFlash(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  local: number
) {
  if (local < 0 || local > FLASH_END) return
  const progress = local / FLASH_END
  graphics.fillStyle(WHITE, 1 - progress)
  graphics.fillCircle(center.x, center.y, radius * (1 + 0.4 * progress))
}

/**
 * The cast: a pulse charged at Drampa's mouth flies to the target and lands
 * with the server's hit, under a lunar ring and a circle of blue flames.
 */
function dragonPulseCastAnimation(args: AbilityAnimationArgs) {
  const { scene, positionX, positionY, targetX, targetY, flip } = args
  if (!isBoardCell(positionX, positionY)) return
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(args.pokemonsOnBoard, positionX, positionY)
  const casterAnchors = getPokemonAnchors(casterSprite, {
    x: casterCell[0],
    y: casterCell[1]
  })

  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : undefined
  const targetSprite = hasTarget
    ? findPokemonAt(args.pokemonsOnBoard, targetX, targetY)
    : undefined
  let targetAnchors = targetCell
    ? getPokemonAnchors(targetSprite, { x: targetCell[0], y: targetCell[1] })
    : undefined
  const aimX = targetAnchors ? targetAnchors.x - casterAnchors.x : flip ? -1 : 1
  const aimY = targetAnchors ? targetAnchors.y - casterAnchors.y : 0
  const aimLength = Math.hypot(aimX, aimY) || 1
  let dir = { x: aimX / aimLength, y: aimY / aimLength }

  const overlay = addPokemonTintOverlay(scene, targetSprite, WHITE)
  const ringTurn = random(0, Math.PI * 2)
  const shocks = SHOCK_RINGS.map((at, index) => ({
    at: LAUNCH + at * (CONTACT - LAUNCH),
    start: ringTurn + index * 2.1,
    span: random(1.3, 1.6) * Math.PI
  }))
  const spikes = Array.from({ length: BURST_SPIKES }, (_, index) =>
    index % 2 === 0 ? random(0.85, 1) : random(0.5, 0.7)
  )
  const spikeTurn = random(0, Math.PI * 2)
  const fire = createFireRing(1)
  let launchPoint: Point | undefined

  const [front, ground, back] = addProceduralEffect(scene, {
    depths: [
      DEPTH.HIT_FX_ABOVE_POKEMON,
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.HIT_FX_BELOW_POKEMON
    ],
    duration: CAST_DURATION,
    delay: args.delay,
    companions: [overlay],
    onUpdate: (elapsed) => {
      // Follow the target until it is hit; keep its last place if it dies.
      if (targetAnchors && targetSprite?.active && elapsed <= CONTACT) {
        targetAnchors = getPokemonAnchors(targetSprite, targetAnchors)
      }
      const mouth = launchPoint ??
        getMouthPoint(casterSprite) ?? {
          x: casterAnchors.x + dir.x * 14,
          y: casterAnchors.top + 14
        }
      if (elapsed >= LAUNCH && !launchPoint) launchPoint = mouth
      const impact = targetAnchors ? getBodyPoint(targetAnchors) : undefined
      if (impact) {
        const dx = impact.x - mouth.x
        const dy = impact.y - mouth.y
        const length = Math.hypot(dx, dy)
        if (length > 1) dir = { x: dx / length, y: dy / length }
      }

      drawCharge(elapsed, mouth)
      if (impact) {
        drawFlight(elapsed, mouth, impact)
        const local = elapsed - CONTACT
        if (targetAnchors) {
          drawLunarRing(ground, targetAnchors, dir, local)
          drawFireRing(front, back, targetAnchors, FIRE_RING, fire, local)
        }
        drawStarburst(front, impact, dir, spikes, spikeTurn, local)
        drawFlash(front, impact, 14, local)
        syncHitTint(overlay, targetSprite, local, TINT_ALPHA)
      }
    }
  })

  const drawCharge = (elapsed: number, mouth: Point) => {
    if (elapsed < LAUNCH) {
      const grow = clamp01(elapsed / LAUNCH)
      const radius = Phaser.Math.Linear(
        ORB_RADIUS[0],
        ORB_RADIUS[1],
        1 - (1 - grow) ** 2
      )
      drawOrb(front, mouth, radius, 1, dir, clamp01(elapsed / CHARGE_FADE_IN))

      // A ring closes in on the forming orb, flattened along the aim.
      if (elapsed >= CHARGE_RING_START) {
        const close = clamp01(
          (elapsed - CHARGE_RING_START) / (LAUNCH - CHARGE_RING_START)
        )
        drawRingArc(
          front,
          mouth,
          dir,
          Phaser.Math.Linear(
            CHARGE_RING_RADIUS[0],
            CHARGE_RING_RADIUS[1],
            close * close
          ),
          0.42 + 0.4 * Math.abs(dir.y),
          ringTurn + close * 2,
          Math.PI * 1.7,
          3,
          clamp01((elapsed - CHARGE_RING_START) / CHARGE_FADE_IN)
        )
      }
    } else if (elapsed < LAUNCH + LAUNCH_FLASH_END) {
      const flash = (elapsed - LAUNCH) / LAUNCH_FLASH_END
      drawFourStar(front, mouth, 22 * (1 - flash * 0.6), 1 - flash * flash)
    }
  }

  const drawFlight = (elapsed: number, start: Point, impact: Point) => {
    const progress = (elapsed - LAUNCH) / (CONTACT - LAUNCH)
    for (const shock of shocks) {
      const local = elapsed - shock.at
      if (local < 0 || local > SHOCK_DURATION) continue
      const fraction = (shock.at - LAUNCH) / (CONTACT - LAUNCH)
      const out = 1 - (1 - local / SHOCK_DURATION) ** 2
      drawRingArc(
        front,
        {
          x: Phaser.Math.Linear(start.x, impact.x, fraction),
          y: Phaser.Math.Linear(start.y, impact.y, fraction)
        },
        dir,
        Phaser.Math.Linear(SHOCK_RADIUS[0], SHOCK_RADIUS[1], out),
        SHOCK_SQUASH + 0.4 * Math.abs(dir.y),
        shock.start + out * 0.8,
        shock.span,
        4 * (1 - out * 0.5),
        1 - (local / SHOCK_DURATION) ** 2
      )
    }
    if (progress < 0 || progress >= 1) return
    const head = {
      x: Phaser.Math.Linear(start.x, impact.x, progress),
      y: Phaser.Math.Linear(start.y, impact.y, progress)
    }
    const traveled = Math.hypot(head.x - start.x, head.y - start.y)
    drawWake(
      front,
      head,
      dir,
      ORB_RADIUS[1],
      Math.min(WAKE_LENGTH, traveled),
      1
    )
    drawOrb(front, head, ORB_RADIUS[1], ORB_STRETCH, dir, 1)
  }
}

/** A flame bolt `progress` of the way from `source` to `impact`. */
function drawBolt(
  graphics: GameObjects.Graphics,
  source: Point,
  impact: Point,
  progress: number,
  scale: number
) {
  const dx = impact.x - source.x
  const dy = impact.y - source.y
  const length = Math.hypot(dx, dy) || 1
  const dir = { x: dx / length, y: dy / length }
  const eased = Phaser.Math.Easing.Quadratic.In(clamp01(progress))
  const head = { x: source.x + dx * eased, y: source.y + dy * eased }
  const radius = Math.max(5, BOLT_RADIUS * scale)
  drawWake(graphics, head, dir, radius, Math.min(BOLT_WAKE, length * eased), 1)
  drawOrb(graphics, head, radius, ORB_STRETCH, dir, 1)
}

type ReverbFlare = { owner?: GameObjects.Graphics; start: number; hits: number }

/** Live fire rings per scene and cell, so simultaneous hits can share one. */
const reverbFlares = new WeakMap<object, Map<string, ReverbFlare[]>>()

/**
 * One reverberation: a blue flame bolt jumps from the enemy it comes from to
 * the next one, which flares in a smaller circle of flames. Hits landing on
 * one unit at once each keep their bolt but share one ring and one tint,
 * raised a little per extra hit.
 */
function dragonPulseReverbAnimation(args: AbilityAnimationArgs, wave: number) {
  const { scene, positionX, positionY, targetX, targetY, flip } = args
  if (!isBoardCell(targetX, targetY)) return
  const scale = REVERB_SCALE[wave] ?? 1
  const victimCell = transformEntityCoordinates(targetX, targetY, flip)
  const victimSprite = findPokemonAt(args.pokemonsOnBoard, targetX, targetY)
  let victim = getPokemonAnchors(victimSprite, {
    x: victimCell[0],
    y: victimCell[1]
  })
  const hasSource =
    isBoardCell(positionX, positionY) &&
    (positionX !== targetX || positionY !== targetY)
  const sourceCell = hasSource
    ? transformEntityCoordinates(positionX, positionY, flip)
    : undefined
  const sourceSprite = hasSource
    ? findPokemonAt(args.pokemonsOnBoard, positionX, positionY)
    : undefined
  const source = sourceCell
    ? getBodyPoint(
        getPokemonAnchors(sourceSprite, { x: sourceCell[0], y: sourceCell[1] })
      )
    : undefined
  const arrival = source ? BOLT_TRAVEL : 0
  // Follow the victim until the bolt reaches it; keep its last place after.
  const track = (elapsed: number) => {
    if (victimSprite?.active && elapsed <= arrival) {
      victim = getPokemonAnchors(victimSprite, victim)
    }
    return getBodyPoint(victim)
  }

  const start = scene.time.now + Math.max(0, args.delay ?? 0) + arrival
  let flares = reverbFlares.get(scene)
  if (!flares) {
    flares = new Map()
    reverbFlares.set(scene, flares)
  }
  const key = `${targetX},${targetY}`
  const live = (flares.get(key) ?? []).filter((flare) => flare.owner?.active)
  flares.set(key, live)
  const shared = live.find(
    (flare) => Math.abs(flare.start - start) < MERGE_WINDOW
  )
  if (shared) {
    shared.hits++
    if (!source) return
    let bolt: GameObjects.Graphics | undefined
    ;[bolt] = addProceduralEffect(scene, {
      depths: [DEPTH.HIT_FX_ABOVE_POKEMON],
      duration: arrival,
      delay: args.delay,
      onUpdate: (elapsed) => {
        if (bolt)
          drawBolt(bolt, source, track(elapsed), elapsed / arrival, scale)
      }
    })
    return
  }

  const flare: ReverbFlare = { start, hits: 1 }
  const overlay = addPokemonTintOverlay(scene, victimSprite, WHITE)
  const fire = createFireRing(scale)

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: arrival + FIRE_LIFE + 20,
    delay: args.delay,
    companions: [overlay],
    onUpdate: (elapsed) => {
      const impact = track(elapsed)
      if (source && elapsed < arrival) {
        drawBolt(front, source, impact, elapsed / arrival, scale)
      }
      const local = elapsed - arrival
      if (local < 0) return
      const boost = Math.min(
        REVERB_MAX_BOOST,
        1 + REVERB_HIT_BOOST * (flare.hits - 1)
      )
      drawFireRing(front, back, victim, FIRE_RING * scale, fire, local, boost)
      drawFlash(front, impact, 10 * scale, local)
      syncHitTint(
        overlay,
        victimSprite,
        local,
        Math.min(REVERB_TINT_MAX, (REVERB_TINT_ALPHA[wave] ?? 0.5) * boost)
      )
    }
  })
  flare.owner = front
  live.push(flare)
}

export const dragonPulseAnimation: AbilityAnimation = (args) => {
  const wave = Number(args.data?.wave)
  if (wave === 1 || wave === 2) dragonPulseReverbAnimation(args, wave)
  else dragonPulseCastAnimation(args)
}
