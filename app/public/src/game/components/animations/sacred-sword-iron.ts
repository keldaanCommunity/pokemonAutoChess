import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonRims,
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  getQuadraticBezierPoint,
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonRims
} from "./helpers"
import {
  type Burst,
  type Cut,
  createBurst,
  createShards,
  drawBurst,
  drawCut,
  drawShard,
  drawSplinter,
  type Point,
  type Shard,
  syncCutTint,
  vector
} from "./sacred-sword-marks"

const { FloatBetween, Linear } = Phaser.Math
const { Easing } = Phaser.Math

/** Cobalion's Shoot animation at natural speed: total, and the frame lowering the head. */
const SHOOT_DURATION = 27 * DURATION_UNIT_MS
const STRIKE_TIME = 10 * DURATION_UNIT_MS

// Raised blade, in ms before STRIKE_TIME; it follows a faster sprite.
const RIM_IN = 80
const BLADE_START = 20
const BLADE_GROW = 110
const SWING_START = 195
const WAKE_LAG = 32
/** Share of the blade's length covered by its wake, near the tip. */
const WAKE_DEPTH = 0.26

// In ms from the strike.
const BLADE_FADE = [30, 110]
const RIM_FADE = [90, 230]
const END = 440

/** Length of the raised blade, without any fallen ally and from FULL_SIZE_ALLIES. */
const BLADE_LENGTH = [64, 110] as const
const BLADE_WIDTH = [15, 21] as const
const FULL_SIZE_ALLIES = 6
/** Bend of the blade, as a share of its length. */
const BLADE_BEND = 0.1
/** How far the blade goes past the center of the target. */
const BLADE_REACH = 32

// Glow of each fallen ally, from the ground to the blade, before the swing.
const MAX_GLOWS = 8
const GLOW_TRAVEL = 160

// Light flowing back to the caster when the KO restores PP, from the strike.
const MAX_RETURNS = 6
const RETURN_DELAY = 70
const RETURN_STAGGER = 22
const RETURN_TRAVEL = 230
const RETURN_GLOW = 200

const WHITE = 0xffffff
const ICE = 0xb4f9ff
const CYAN = 0x2ee0f0
const RIM = 0x0d4a63
const GOLD = 0xf2ad0c
const YELLOW = 0xffe75c
const CREAM = 0xfffbe0
const TINT = 0xd4fcff

const CUT_STYLE = { width: 16, rim: RIM, colors: [CYAN, ICE, WHITE] } as const
const FLASH_COLORS = [YELLOW, CREAM, WHITE] as const
const BURST_COLORS = [GOLD, YELLOW, CREAM] as const
const FLASH = 40
const CYAN_SPLINTER = [RIM, CYAN, WHITE] as const
const GOLD_SPLINTER = [0x8a5a00, YELLOW, WHITE] as const

const RIM_LAYERS = [
  { tint: CYAN, radius: 6, alpha: 0.45 },
  { tint: ICE, radius: 3.5, alpha: 0.95 }
] as const

/**
 * Cobalion's forehead, between its horns, from the center of the frame in source
 * pixels: facing down, down-right, right, up-right and up (the other facings are
 * mirrored). In each, Shoot frames 0-1, 2, 3, 4-10 and 11, then any other animation.
 */
const FOREHEAD: readonly (readonly (readonly [number, number])[])[] = [
  [
    [0, -25],
    [0, -27],
    [0, -15],
    [0, -11],
    [0, -14],
    [0, -16]
  ],
  [
    [2, -23],
    [0, -25],
    [8, -17],
    [13, -12],
    [10, -15],
    [7, -17]
  ],
  [
    [0, -26],
    [-2, -26],
    [9, -19],
    [14, -19],
    [9, -20],
    [9, -19]
  ],
  [
    [1, -24],
    [-1, -22],
    [8, -24],
    [13, -29],
    [10, -25],
    [8, -21]
  ],
  [
    [0, -27],
    [0, -25],
    [0, -25],
    [0, -29],
    [0, -26],
    [0, -24]
  ]
]

function getPose(animation: string, frame: number) {
  if (animation !== "Shoot") return 5
  if (frame < 2) return 0
  if (frame < 4) return frame - 1
  return frame < 11 ? 3 : 4
}

/** World position of the caster's forehead; the top of the body for another Pokemon. */
function getForehead(
  pokemon: PokemonSprite | undefined,
  fallback: Point,
  aim: Point
): Point {
  const sprite = pokemon?.active ? pokemon.sprite : undefined
  if (sprite?.active && sprite.texture.key === PkmIndex[Pkm.COBALION]) {
    const match = /\/(\w+)\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
    if (match) {
      const direction = Number(match[2])
      const mirrored = direction > 4
      const [x, y] =
        FOREHEAD[mirrored ? 8 - direction : direction][
          getPose(match[1], Number(match[3]))
        ]
      const point = sprite
        .getWorldTransformMatrix()
        .transformPoint(mirrored ? -x : x, y)
      return { x: point.x, y: point.y }
    }
  }
  const anchors = getPokemonAnchors(pokemon, fallback)
  return { x: anchors.x + aim.x * 12, y: anchors.top + 10 }
}

/** Long sword of light bent backward toward its tip, white inside and cyan outside. */
function drawBlade(
  graphics: GameObjects.Graphics,
  from: Point,
  angle: number,
  length: number,
  width: number,
  bend: number
) {
  if (length < 4 || width < 1) return
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const steps = 12
  const halfAt = (share: number) =>
    share < 0.1
      ? 0.5 + 5 * share
      : share < 0.5
        ? 1
        : ((1 - share) / 0.5) ** 0.75
  const layer = (color: number, share: number, end: number, grow: number) => {
    const side = (sign: number) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const f = i / steps
        const along = f * (length * end + grow) - (f ? 0 : grow)
        const across =
          bend * length * (f * end) ** 2 +
          sign * ((width / 2) * share * halfAt(f) + (f < 1 ? grow : 0))
        return vector(
          from.x + cos * along - sin * across,
          from.y + sin * along + cos * across
        )
      })
    graphics
      .fillStyle(color, 1)
      .fillPoints([...side(-1), ...side(1).reverse()], true)
  }
  // Thinner on a blade going out, which would end as a dark line.
  layer(RIM, 1, 1, 2.5 * clamp01(width / 10))
  layer(CYAN, 1, 1, 0)
  layer(ICE, 0.54, 0.92, 0)
  layer(WHITE, 0.24, 0.82, 0)
}

const toCount = (value: unknown, max: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Phaser.Math.Clamp(Math.floor(value), 0, max)
    : 0

/**
 * Sacred Sword of the Iron Will: a tall blade of light grows from the caster's
 * forehead, fed by a glow per fallen ally, then falls on the target. If the KO
 * restores PP, its light flows back to the caster.
 */
export const sacredSwordIronAnimation: AbilityAnimation = (args) => {
  const { scene, pokemonsOnBoard, positionX, positionY, flip } = args
  const { targetX, targetY, data, delay = 0 } = args
  if (!isBoardCell(positionX, positionY)) return
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const cell = { x: cellX, y: cellY }

  const hasTarget = isBoardCell(targetX, targetY)
  const target = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const [targetCellX, targetCellY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [cellX + 96, cellY]
  const targetCell = { x: targetCellX, y: targetCellY }
  let targetAnchors = getPokemonAnchors(target, targetCell)
  const distance = Math.hypot(targetCellX - cellX, targetCellY - cellY)
  const aim = distance
    ? {
        x: (targetCellX - cellX) / distance,
        y: (targetCellY - cellY) / distance
      }
    : { x: 1, y: 0 }

  const fallenAllies = toCount(data?.fallenAllies, 64)
  const size = clamp01(fallenAllies / FULL_SIZE_ALLIES)
  // There is one splinter of light per fallen ally: larger when there are few.
  const splinterScale = Linear(1.5, 1, clamp01((fallenAllies - 1) / 3))
  // The cast tween starts a frame after the sprite.
  const strike =
    getSpriteFrameTimes(caster, Ability.SACRED_SWORD_IRON, SHOOT_DURATION, [
      STRIKE_TIME
    ])[0] -
    1000 / 60

  // Raised to the sky, leaning back from a target above so that it still falls.
  const side = aim.x < -0.1 ? -1 : 1
  const lean = 0.14 + 0.42 * Math.max(0, -aim.y) ** 2
  const raisedAngle = -Math.PI / 2 - side * lean

  const glowCount = Math.min(fallenAllies, MAX_GLOWS)
  const firstAngle = FloatBetween(0, Math.PI * 2)
  const glows = Array.from({ length: glowCount }, (_, i) => {
    const angle =
      firstAngle + ((i + FloatBetween(-0.2, 0.2)) / glowCount) * Math.PI * 2
    const radius = FloatBetween(44, 54)
    return {
      start: (i / glowCount) * (SWING_START - GLOW_TRAVEL),
      offset: {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO
      },
      height: FloatBetween(0.25, 0.6)
    }
  })

  const returns = Array.from(
    {
      length: data?.restoresPP
        ? Phaser.Math.Clamp(fallenAllies, 1, MAX_RETURNS)
        : 0
    },
    (_, i) => ({
      start: strike + RETURN_DELAY + i * RETURN_STAGGER,
      offset: { x: FloatBetween(-14, 14), y: FloatBetween(-14, 10) },
      sway: FloatBetween(24, 36) * (i % 2 ? -1 : 1)
    })
  )
  const arrivals = returns.map(({ start }) => start + RETURN_TRAVEL)

  const tint = addPokemonTintOverlay(scene, target, TINT)
  const rims = addPokemonRims(scene, caster, RIM_LAYERS)
  let struck = false
  let cut: Cut | undefined
  let burst: Burst | undefined
  let shards: Shard[] = []

  /** Swing of the blade, from 0 when raised to 1 on the target. */
  const getSwing = (windup: number) =>
    Easing.Quadratic.In(
      clamp01((windup - SWING_START) / (STRIKE_TIME - SWING_START))
    )

  const strikeTarget = (forehead: Point) => {
    struck = true
    if (!hasTarget) return
    if (target?.active) targetAnchors = getPokemonAnchors(target, targetCell)
    const center = { x: targetAnchors.x, y: targetAnchors.center + 2 }
    const angle = Math.atan2(center.y - forehead.y, center.x - forehead.x)
    cut = { center, angle, length: 108, bow: -side }
    burst = createBurst(center, 30, angle)
    shards = createShards(center, angle, 10, 1.1, CYAN_SPLINTER, GOLD_SPLINTER)
  }

  const [back, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: Math.max(strike + END, ...arrivals.map((at) => at + RETURN_GLOW)),
    delay,
    companions: [tint, ...rims.map((rim) => rim.overlay)],
    onUpdate: (t) => {
      // Times of the raised blade, stretched or compressed to the sprite's strike.
      const windup = (t * STRIKE_TIME) / strike
      const age = t - strike
      const forehead = getForehead(caster, cell, aim)
      if (!struck && age >= 0) strikeTarget(forehead)

      if (caster?.active) {
        const lit =
          clamp01(windup / RIM_IN) *
          (1 - clamp01((age - RIM_FADE[0]) / (RIM_FADE[1] - RIM_FADE[0])))
        syncPokemonRims(
          rims,
          caster.sprite,
          Math.max(lit, getReturnGlow(t)) * caster.sprite.alpha
        )
      }
      // The cut is a frame old, to be seen as the head comes down. The blade that
      // made it uncovers it as it goes out.
      if (cut) drawCut(front, cut, age + 1000 / 60, CUT_STYLE)
      if (!caster || caster.active) {
        drawSword(windup, age, forehead)
        drawGlows(windup, forehead)
      }

      syncCutTint(tint, target, age)
      if (burst) {
        drawBurst(front, burst, age, age < FLASH ? FLASH_COLORS : BURST_COLORS)
      }
      for (const shard of shards) drawShard(front, shard, age)
      drawReturns(t)
    }
  })

  /** Share of the fallen allies' glows that have reached the blade. */
  function getFed(windup: number) {
    if (!glowCount) return 0
    const fed = glows.reduce(
      (sum, { start }) =>
        sum + clamp01((windup - start - GLOW_TRAVEL * 0.8) / 40),
      0
    )
    return (fed / glowCount) * size
  }

  function drawSword(windup: number, age: number, forehead: Point) {
    const grown = Easing.Back.Out(clamp01((windup - BLADE_START) / BLADE_GROW))
    const fade = clamp01(
      (age - BLADE_FADE[0]) / (BLADE_FADE[1] - BLADE_FADE[0])
    )
    if (grown <= 0 || fade >= 1) return
    const fed = getFed(windup)
    const end = { x: targetAnchors.x, y: targetAnchors.center + 2 }
    const toEnd = {
      angle: Math.atan2(end.y - forehead.y, end.x - forehead.x),
      length: Math.hypot(end.x - forehead.x, end.y - forehead.y) + BLADE_REACH
    }
    // Drawn back a little, then swung over the shortest way around the caster.
    const drawn = Easing.Sine.InOut(clamp01((windup - 110) / 80)) * 0.16
    const start = raisedAngle - side * drawn
    const turn = Phaser.Math.Angle.Wrap(toEnd.angle - start)
    const raisedLength = Linear(BLADE_LENGTH[0], BLADE_LENGTH[1], fed) * grown
    const poseAt = (swing: number) => ({
      angle: start + turn * swing,
      length: Linear(raisedLength, toEnd.length, swing),
      bend: -Math.sign(turn) * BLADE_BEND * (1 - swing)
    })

    const swing = getSwing(windup)
    drawWake(getSwing(windup - WAKE_LAG), swing, poseAt, forehead)
    const { angle, length, bend } = poseAt(swing)
    const left = 1 - Easing.Quadratic.In(fade)
    const width =
      Linear(BLADE_WIDTH[0], BLADE_WIDTH[1], Math.max(fed, swing * 0.5)) * left
    // Raised by a caster seen from behind, the blade starts in front of its face.
    const layer = aim.y < -0.5 && swing < 0.3 ? back : front
    drawBlade(layer, forehead, angle, length, width, bend)
  }

  /** Light left behind by the outer half of the blade as it falls. */
  function drawWake(
    from: number,
    to: number,
    poseAt: (swing: number) => { angle: number; length: number; bend: number },
    forehead: Point
  ) {
    if (to - from < 0.1) return
    // A short wake as deep as a long one would look like an arrowhead.
    const fullDepth = WAKE_DEPTH * clamp01((to - from) / 0.4)
    const steps = 14
    const edge = (depth: number, grow: number) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const f = i / steps
        const { angle, length, bend } = poseAt(Linear(from, to, f))
        const tipAngle = angle + Math.atan(bend)
        const radius = length * (0.98 - fullDepth * depth * f ** 0.8) + grow
        return vector(
          forehead.x + Math.cos(tipAngle) * radius,
          forehead.y + Math.sin(tipAngle) * radius
        )
      })
    const band = (color: number, start: number, end: number, grow = 0) =>
      front
        .fillStyle(color, 1)
        .fillPoints([...edge(start, grow), ...edge(end, -grow).reverse()], true)
    band(RIM, 0, 1, 2.5)
    band(CYAN, 0, 1)
    band(ICE, 0.08, 0.62)
    band(WHITE, 0.14, 0.36)
  }

  /** Glows of the fallen allies, rising from the ground into the blade. */
  function drawGlows(windup: number, forehead: Point) {
    if (!glowCount) return
    const ground = getPokemonAnchors(caster, cell)
    for (const { start, offset, height } of glows) {
      const p = (windup - start) / GLOW_TRAVEL
      if (p < 0 || p >= 1) continue
      const origin = { x: ground.x + offset.x, y: ground.y + offset.y }
      const reach = BLADE_LENGTH[0] * height
      const path = {
        start: origin,
        control: { x: origin.x, y: forehead.y - reach * 0.4 },
        end: {
          x: forehead.x + Math.cos(raisedAngle) * reach,
          y: forehead.y + Math.sin(raisedAngle) * reach
        }
      }
      const u = Easing.Quadratic.In(p)
      const point = getQuadraticBezierPoint(path, u)
      const next = getQuadraticBezierPoint(path, Math.min(1, u + 0.05))
      const scale = splinterScale * clamp01(p / 0.2) * (1 - 0.3 * p)
      drawSplinter(
        offset.y < 0 ? back : front,
        point.x,
        point.y,
        Math.atan2(next.y - point.y, next.x - point.x),
        26 * scale,
        11 * scale,
        CYAN_SPLINTER
      )
    }
  }

  /** Light of the blade flowing back into the caster. */
  function drawReturns(t: number) {
    if (!returns.length || (caster && !caster.active)) return
    const anchors = getPokemonAnchors(caster, cell)
    const end = { x: anchors.x, y: anchors.center }
    for (const { start, offset, sway } of returns) {
      const p = (t - start) / RETURN_TRAVEL
      if (p < 0 || p >= 1) continue
      const origin = {
        x: targetAnchors.x + offset.x,
        y: targetAnchors.center + offset.y
      }
      const dx = end.x - origin.x
      const dy = end.y - origin.y
      const length = Math.hypot(dx, dy) || 1
      const path = {
        start: origin,
        control: {
          x: origin.x + dx * 0.4 - (dy / length) * sway,
          y: origin.y + dy * 0.4 + (dx / length) * sway - 12
        },
        end
      }
      const u = Easing.Quadratic.In(p)
      const point = getQuadraticBezierPoint(path, u)
      const next = getQuadraticBezierPoint(path, Math.min(1, u + 0.05))
      const scale = splinterScale * clamp01(p / 0.2) * (1 - 0.35 * p)
      drawSplinter(
        front,
        point.x,
        point.y,
        Math.atan2(next.y - point.y, next.x - point.x),
        24 * scale,
        11 * scale,
        CYAN_SPLINTER
      )
    }
  }

  function getReturnGlow(t: number) {
    return arrivals.reduce((level, at) => {
      const since = t - at
      if (since < -30) return level
      return Math.max(
        level,
        since < 0
          ? 1 + since / 30
          : 1 - Easing.Quadratic.In(clamp01(since / RETURN_GLOW))
      )
    }, 0)
  }
}
