import Phaser, { type GameObjects } from "phaser"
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
  addPokemonRims,
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  findPokemonAt,
  getImpactCells,
  getPokemonAnchors,
  getQuadraticBezierPoint,
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonRims,
  syncPokemonTintOverlay
} from "./helpers"

const { FloatBetween } = Phaser.Math
const { Easing } = Phaser.Math

// Dash, in ms from the cast; its damage is applied at the cast. The caster's
// sprite rears up, then lowers its head at STRIKE_TIME: the caster is held in
// place until DASH_LAUNCH, then crosses its target as the head comes down.
const DASH_DURATION = 760
/** Virizion's Shoot animation at natural speed: total, and the frame lowering the head. */
const SHOOT_DURATION = 27 * DURATION_UNIT_MS
const STRIKE_TIME = 10 * DURATION_UNIT_MS
const DASH_LAUNCH = 85
/** The cross is cut at the latest then (late or missing move). */
const MAX_CONTACT = 300
/** The blade reaches the target before the body does. */
const CONTACT_REACH = 26
const BLADE_GROW = 100
const BLADE_LENGTH = 50
/** The blade stays lit until the slash of a third cast would take over. */
const BLADE_FADE = [345, 430]
const RIM_IN = 80
const RIM_FADE = [280, 400]
const TRAIL_LIFE = 130
const TRAIL_WIDTH = 13

// Slash of every third cast, in ms from its own event (its damage and heal).
const SLASH_DURATION = 740
const SWEEP = 220
const SWEEP_TAIL = 110
const SWEEP_SPAN = 2.5
/** The blade is swung at head height, so its circle is rounder than a ground ring. */
const SWEEP_RATIO = 0.74
const SWEEP_RADIUS = 112
const SWEEP_THICKNESS = 30
/** The blade is drawn back slightly before it sweeps. */
const SWEEP_LEAD = 0.2
/** Time for the blade to leave the forehead and reach the length of the sweep. */
const SWEEP_OPEN = 60
const HEAL_DELAY = 40
const HEAL_STAGGER = 18
const HEAL_TRAVEL = 210
const HEAL_GLOW = 200

// Marks on each enemy cut, in ms from its contact.
const CUT_GAP = 55
const CUT_REVEAL = 65
const CUT_HOLD = 110
const CUT_THIN_END = 330
const CUT_FADE_END = 420
const CUT_WIDTH = 10
const BURST_LIFE = 170
const SHARD_LIFE = 260
const TINT_PEAK = 60
const TINT_END = 280

const WHITE = 0xffffff
const MINT = 0xb9ffd0
const LEAF = 0x55d862
const RIM = 0x176b36
const GOLD = 0xf2ad0c
const YELLOW = 0xffe75c
const CREAM = 0xfffbe0
const TINT = 0xc4ffd4

type Point = { x: number; y: number }

const vector = (x: number, y: number) => new Phaser.Math.Vector2(x, y)

/**
 * Virizion's forehead, between its horns, from the center of the frame in source
 * pixels: facing down, down-right, right, up-right and up (the other facings are
 * mirrored). In each, Shoot frames 0-2, 3, 4-10 and 11, then any other animation.
 */
const FOREHEAD: readonly (readonly (readonly [number, number])[])[] = [
  [
    [-1, -28],
    [-1, -12],
    [-1, -7],
    [-1, -15],
    [-1, -15]
  ],
  [
    [1, -27],
    [10, -13],
    [15, -8],
    [9, -15],
    [8, -16]
  ],
  [
    [1, -23],
    [11, -15],
    [16, -15],
    [11, -17],
    [10, -17]
  ],
  [
    [1, -20],
    [6, -14],
    [11, -19],
    [7, -20],
    [6, -19]
  ],
  [
    [-1, -20],
    [-1, -14],
    [-1, -19],
    [-1, -21],
    [-1, -20]
  ]
]

/** World position of the caster's forehead; the top of the body for another Pokemon. */
function getForehead(
  pokemon: PokemonSprite | undefined,
  fallback: Point,
  aim: Point
): Point {
  const sprite = pokemon?.active ? pokemon.sprite : undefined
  if (sprite?.active && sprite.texture.key === PkmIndex[Pkm.VIRIZION]) {
    const match = /\/(\w+)\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
    if (match) {
      const direction = Number(match[2])
      const mirrored = direction > 4
      const frame = Number(match[3])
      const pose =
        match[1] !== "Shoot"
          ? 4
          : frame < 3
            ? 0
            : frame === 3
              ? 1
              : frame < 11
                ? 2
                : 3
      const [x, y] = FOREHEAD[mirrored ? 8 - direction : direction][pose]
      const point = sprite
        .getWorldTransformMatrix()
        .transformPoint(mirrored ? -x : x, y)
      return { x: point.x, y: point.y }
    }
  }
  const anchors = getPokemonAnchors(pokemon, fallback)
  return { x: anchors.x + aim.x * 12, y: anchors.top + 10 }
}

/** Blade of light: a tapered sword from `from`, white inside, leaf green outside. */
function drawBlade(
  graphics: GameObjects.Graphics,
  from: Point,
  angle: number,
  length: number,
  width: number
) {
  if (length < 3) return
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const layer = (color: number, half: number, start: number, end: number) => {
    const at = (along: number, across: number) =>
      vector(
        from.x + cos * along - sin * across,
        from.y + sin * along + cos * across
      )
    graphics
      .fillStyle(color, 1)
      .fillPoints(
        [
          at(start, -half * 0.55),
          at(start + (end - start) * 0.3, -half),
          at(start + (end - start) * 0.72, -half * 0.72),
          at(end, 0),
          at(start + (end - start) * 0.72, half * 0.72),
          at(start + (end - start) * 0.3, half),
          at(start, half * 0.55)
        ],
        true
      )
  }
  layer(RIM, width / 2 + 2, -3, length + 4)
  layer(LEAF, width / 2, -1, length)
  layer(MINT, width * 0.34, 0, length * 0.92)
  layer(WHITE, width * 0.17, 1, length * 0.84)
}

type Cut = {
  start: number
  center: Point
  angle: number
  length: number
  /** Side toward which the cut bows as it lingers. */
  bow: number
}

/** A cut revealed from end to end, which thins out into a pale green arc. */
function drawCut(graphics: GameObjects.Graphics, cut: Cut, t: number) {
  const age = t - cut.start
  if (age < 0 || age >= CUT_FADE_END) return
  const head = Easing.Cubic.Out(clamp01(age / CUT_REVEAL))
  const thin = clamp01((age - CUT_HOLD) / (CUT_THIN_END - CUT_HOLD))
  const alpha =
    1 - clamp01((age - CUT_THIN_END) / (CUT_FADE_END - CUT_THIN_END))
  const width = CUT_WIDTH + (2 - CUT_WIDTH) * Easing.Cubic.Out(thin)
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
  if (thin < 1) layer(RIM, 1, 1.5 * (1 - thin))
  layer(thin > 0.5 ? MINT : LEAF, 1, 0)
  if (width > 3) {
    layer(MINT, 0.66, 0)
    layer(WHITE, 0.32, 0)
  }
}

type Burst = {
  start: number
  center: Point
  radius: number
  /** Direction toward which the longest spikes are thrown. */
  angle: number
  rays: { angle: number; length: number }[]
}

function createBurst(
  start: number,
  center: Point,
  radius: number,
  angle: number
): Burst {
  const count = 9
  return {
    start,
    center,
    radius,
    angle,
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

/** Small gold flash of the contact: grows, holds, then closes on itself. */
function drawBurst(graphics: GameObjects.Graphics, burst: Burst, t: number) {
  const age = t - burst.start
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
  layer(GOLD, 1)
  layer(YELLOW, 0.78)
  layer(CREAM, 0.5)
}

type Shard = {
  start: number
  center: Point
  angle: number
  reach: number
  length: number
  gold: boolean
}

function createShards(
  start: number,
  center: Point,
  angle: number,
  count: number,
  scale: number
): Shard[] {
  return Array.from({ length: count }, (_, i) => {
    // Most fly on with the blade, a few kick back.
    const forward = i % 4 !== 3
    return {
      start: start + 30 + FloatBetween(0, 30),
      center,
      angle: angle + (forward ? 0 : Math.PI) + FloatBetween(-0.9, 0.9),
      reach: (forward ? FloatBetween(34, 48) : FloatBetween(24, 34)) * scale,
      length: (forward ? 13 : 10) * scale,
      gold: i % 3 === 1
    }
  })
}

/** Pointed splinter of light centered on (x, y). */
function drawSplinter(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  colors: readonly [rim: number, fill: number, core: number],
  alpha = 1
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const layer = (color: number, along: number, across: number) =>
    graphics
      .fillStyle(color, alpha)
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

const GREEN_SPLINTER = [RIM, LEAF, CREAM] as const
const GOLD_SPLINTER = [0x8a5a00, YELLOW, WHITE] as const

function drawShard(graphics: GameObjects.Graphics, shard: Shard, t: number) {
  const p = (t - shard.start) / SHARD_LIFE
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
    shard.gold ? GOLD_SPLINTER : GREEN_SPLINTER
  )
}

/** Mint flash of an enemy from the moment it is cut, up to `peak`. */
function syncCutTint(
  overlay: GameObjects.Sprite | undefined,
  target: PokemonSprite | undefined,
  age: number,
  peak: number
) {
  if (!target?.active) return
  const level =
    age < 0
      ? 0
      : age < TINT_PEAK
        ? age / TINT_PEAK
        : 1 - clamp01((age - TINT_PEAK) / (TINT_END - TINT_PEAK))
  syncPokemonTintOverlay(
    overlay,
    target.sprite,
    peak * level * target.sprite.alpha
  )
}

const RIM_LAYERS = [
  { tint: LEAF, radius: 6, alpha: 0.4 },
  { tint: MINT, radius: 3.5, alpha: 0.9 }
] as const

/** Blade of each caster's last dash, put out when the slash takes over from it. */
const litBlades = new WeakMap<PokemonSprite, { out: boolean; angle: number }>()

function getAim(args: AbilityAnimationArgs, from: Point): Point {
  if (isBoardCell(args.targetX, args.targetY)) {
    const [x, y] = transformEntityCoordinates(
      args.targetX,
      args.targetY,
      args.flip
    )
    const length = Math.hypot(x - from.x, y - from.y)
    if (length > 0)
      return { x: (x - from.x) / length, y: (y - from.y) / length }
  }
  return { x: 1, y: 0 }
}

/**
 * The caster rears up as a blade of light grows from its forehead, then dashes
 * through its target, cut by a cross that lingers as two pale arcs.
 */
function dashAnimation(args: AbilityAnimationArgs) {
  const { scene, pokemonsOnBoard, positionX, positionY, flip } = args
  const { targetX, targetY, delay = 0 } = args
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const cell = { x: cellX, y: cellY }
  const aim = getAim(args, cell)
  const aimAngle = Math.atan2(aim.y, aim.x)

  const hasTarget = isBoardCell(targetX, targetY)
  const target = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const [targetCellX, targetCellY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [cellX, cellY]
  let targetAnchors = getPokemonAnchors(target, {
    x: targetCellX,
    y: targetCellY
  })

  // The cast tween starts a frame after the sprite.
  const strike =
    getSpriteFrameTimes(caster, Ability.SACRED_SWORD_GRASS, SHOOT_DURATION, [
      STRIKE_TIME
    ])[0] -
    1000 / 60
  const launch = Math.min(DASH_LAUNCH, strike * 0.55)
  // Raised over the head, leaning forward, before it is lowered on the target.
  const raisedAngle = Math.atan2(-1, aim.x * 0.6 + (aim.y > 0.9 ? 0.25 : 0))
  const swing = Phaser.Math.Angle.Wrap(aimAngle - raisedAngle)

  const blade = { out: false, angle: aimAngle }
  if (caster) litBlades.set(caster, blade)
  const tint = addPokemonTintOverlay(scene, target, TINT)
  const rims = addPokemonRims(scene, caster, RIM_LAYERS)

  let contactAt: number | undefined
  let cuts: Cut[] = []
  let burst: Burst | undefined
  let shards: Shard[] = []
  const trail: { x: number; y: number; at: number }[] = []
  let heldSpeed: number | undefined
  let launchedTo: string | undefined

  const release = () => {
    if (heldSpeed === undefined) return
    if (caster?.active) caster.moveManager.setSpeed(heldSpeed)
    heldSpeed = undefined
  }

  /**
   * Holds the caster's move until the launch, then makes it cross the target at
   * the strike. Each move sets its own speed again (battle-manager).
   */
  const driveDash = (t: number) => {
    if (!caster?.active || !caster.moveManager.isRunning) return false
    const mover = caster.moveManager
    if (t < launch) {
      if (mover.speed > 0) heldSpeed = mover.speed
      mover.setSpeed(0)
      return true
    }
    const move = `${caster.positionX},${caster.positionY}`
    if (move !== launchedTo) {
      launchedTo = move
      const speed = heldSpeed ?? mover.speed
      heldSpeed = undefined
      const toTarget =
        Math.hypot(targetCellX - caster.x, targetCellY - caster.y) -
        CONTACT_REACH
      mover.setSpeed(
        Math.max(speed, (toTarget * 1000) / Math.max(50, strike - t))
      )
    }
    return true
  }

  const hasReachedTarget = () => {
    if (!caster) return true
    const along =
      (targetCellX - caster.x) * aim.x + (targetCellY - caster.y) * aim.y
    return along <= CONTACT_REACH
  }

  const strikeTarget = (t: number) => {
    contactAt = t
    if (!hasTarget) return
    if (target?.active) {
      targetAnchors = getPokemonAnchors(target, {
        x: targetCellX,
        y: targetCellY
      })
    }
    const center = { x: targetAnchors.x, y: targetAnchors.center + 2 }
    const side = aim.x < -0.1 ? -1 : 1
    // Down with the dash, then the opposite diagonal. The first one is a frame
    // old, to be seen as the head comes down.
    cuts = [0, 1].map((k) => ({
      start: t - 1000 / 60 + k * CUT_GAP,
      center,
      angle: k ? Math.PI / 2 + side * 0.72 : Math.PI / 2 - side * 0.72,
      length: 92,
      bow: k ? side : -side
    }))
    burst = createBurst(t, center, 27, aimAngle)
    shards = createShards(t, center, aimAngle, 8, 1)
  }

  const [below, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: DASH_DURATION,
    delay,
    companions: [tint, ...rims.map((rim) => rim.overlay), { destroy: release }],
    onUpdate: (t) => {
      const moving = driveDash(t)
      if (
        contactAt === undefined &&
        (t >= MAX_CONTACT || (moving ? hasReachedTarget() : t >= strike))
      ) {
        strikeTarget(t)
      }

      if (caster?.active) {
        const anchors = getPokemonAnchors(caster, cell)
        if (moving && t >= launch) {
          trail.push({ x: anchors.x, y: anchors.center, at: t })
        }
        syncPokemonRims(
          rims,
          caster.sprite,
          clamp01(t / RIM_IN) *
            (1 - clamp01((t - RIM_FADE[0]) / (RIM_FADE[1] - RIM_FADE[0]))) *
            caster.sprite.alpha
        )
      }
      drawTrail(t)
      drawHorn(t)

      if (contactAt === undefined) return
      syncCutTint(tint, target, t - contactAt, 0.55)
      for (const cut of cuts) drawCut(front, cut, t)
      if (burst) drawBurst(front, burst, t)
      for (const shard of shards) drawShard(front, shard, t)
    }
  })

  function drawHorn(t: number) {
    if (blade.out || (caster && !caster.active)) return
    const grow = Easing.Back.Out(clamp01(t / BLADE_GROW))
    const fade = clamp01((t - BLADE_FADE[0]) / (BLADE_FADE[1] - BLADE_FADE[0]))
    const left = 1 - Easing.Quadratic.In(fade)
    const lowered = Easing.Cubic.In(clamp01((t - launch) / (strike - launch)))
    drawBlade(
      front,
      getForehead(caster, cell, aim),
      raisedAngle + swing * lowered,
      BLADE_LENGTH * grow * left,
      13 * left
    )
  }

  /** Band of light behind the dash, wide at the caster and pointed at its start. */
  function drawTrail(t: number) {
    const marks = trail.filter((mark) => t - mark.at < TRAIL_LIFE)
    if (marks.length < 2) return
    const head = marks[marks.length - 1]
    const tail = marks[0]
    const length = Math.hypot(head.x - tail.x, head.y - tail.y)
    if (length < 6) return
    const cos = (head.x - tail.x) / length
    const sin = (head.y - tail.y) / length
    const fresh = 1 - clamp01((t - head.at) / TRAIL_LIFE)
    const band = (
      color: number,
      half: number,
      shift: number,
      start: number
    ) => {
      const from = {
        x: tail.x + cos * length * start - sin * shift,
        y: tail.y + sin * length * start + cos * shift
      }
      const to = { x: head.x - sin * shift, y: head.y + cos * shift }
      below
        .fillStyle(color, 1)
        .fillPoints(
          [
            vector(from.x, from.y),
            vector(to.x - sin * half, to.y + cos * half),
            vector(to.x + sin * half, to.y - cos * half)
          ],
          true
        )
    }
    const half = TRAIL_WIDTH * fresh
    band(LEAF, half, 0, 0)
    band(MINT, half * 0.62, 0, 0.12)
    band(WHITE, half * 0.26, 0, 0.3)
    // Two thin side streaks, clear of the body.
    for (const side of [-1, 1]) band(MINT, 2.5 * fresh, side * 24, 0.35)
  }
}

/**
 * Every third cast, the caster sweeps the blade all around it: each enemy is cut
 * as the blade passes it, then its light flows back to the caster if it healed.
 */
function slashAnimation(args: AbilityAnimationArgs) {
  const { scene, pokemonsOnBoard, positionX, positionY, flip } = args
  const { data, delay = 0 } = args
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const lit = caster && litBlades.get(caster)

  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const cell = { x: cellX, y: cellY }
  const aim = getAim(args, cell)
  // The sweep goes on from the blade of the dash, first in front of the caster.
  const angle = lit?.angle ?? Math.atan2(aim.y, aim.x)
  const turn = Math.cos(angle) < -0.1 ? -1 : 1
  const from =
    Math.atan2(Math.sin(angle) / SWEEP_RATIO, Math.cos(angle)) -
    turn * SWEEP_LEAD
  // Cell-based: the dash may still be ending.
  const origin = { x: cellX, y: cellY - 16 }
  const pointAt = (angle: number, radius: number) => ({
    x: origin.x + Math.cos(angle) * radius,
    y: origin.y + Math.sin(angle) * radius * SWEEP_RATIO
  })

  const cells = getImpactCells(data)
  const size = Phaser.Math.Clamp(1 - (cells.length - 3) * 0.075, 0.7, 1)
  const healed =
    typeof data?.healReceived === "number" &&
    Number.isFinite(data.healReceived) &&
    data.healReceived > 0
  const motesPerTarget = Phaser.Math.Clamp(
    Math.floor(14 / Math.max(1, cells.length)),
    2,
    3
  )

  const victims = cells.map(({ x, y }) => {
    const target = findPokemonAt(pokemonsOnBoard, x, y)
    const [tx, ty] = transformEntityCoordinates(x, y, flip)
    const anchors = getPokemonAnchors(target, { x: tx, y: ty })
    const direction = Math.atan2((ty - cellY) / SWEEP_RATIO, tx - cellX)
    // Constant angular speed: each contact follows the enemy's direction.
    const at =
      (Phaser.Math.Angle.Normalize((direction - from) * turn) / (Math.PI * 2)) *
      SWEEP
    const center = { x: anchors.x, y: anchors.center + 2 }
    // Along the blade's path at this enemy.
    const along = Math.atan2(ty - cellY, tx - cellX) + (turn * Math.PI) / 2
    return {
      target,
      at,
      overlay: addPokemonTintOverlay(scene, target, TINT),
      cut: { start: at, center, angle: along, length: 84 * size, bow: -turn },
      burst: createBurst(at + 10, center, 20 * size, along),
      shards: createShards(at, center, along, cells.length > 4 ? 3 : 5, size),
      motes: healed
        ? Array.from({ length: motesPerTarget }, (_, i) => ({
            start: at + HEAL_DELAY + i * HEAL_STAGGER + FloatBetween(0, 8),
            from: {
              x: center.x + FloatBetween(-12, 12),
              y: center.y + FloatBetween(-12, 8)
            },
            sway: FloatBetween(14, 30) * (i % 2 ? -1 : 1)
          }))
        : []
    }
  })
  const arrivals = victims.flatMap(({ motes }) =>
    motes.map((mote) => mote.start + HEAL_TRAVEL)
  )
  const rims = arrivals.length ? addPokemonRims(scene, caster, RIM_LAYERS) : []

  const [back, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: SLASH_DURATION,
    delay,
    companions: [
      ...victims.map(({ overlay }) => overlay),
      ...rims.map((rim) => rim.overlay)
    ],
    onUpdate: (t) => {
      if (lit) lit.out = true
      drawSweep(t)
      for (const victim of victims) {
        syncCutTint(victim.overlay, victim.target, t - victim.at, 0.55)
        drawCut(front, victim.cut, t)
        drawBurst(front, victim.burst, t)
        for (const shard of victim.shards) drawShard(front, shard, t)
      }
      drawHeal(t)
    }
  })

  /** Crescent of light trailing the blade; the half behind the caster is drawn below it. */
  function drawSweep(t: number) {
    const turned = clamp01(t / SWEEP) * Math.PI * 2
    const closing = clamp01((t - SWEEP) / SWEEP_TAIL)
    if (closing >= 1) return
    const span = Math.min(SWEEP_SPAN, turned) * (1 - closing)
    const head = from + turn * turned
    const steps = 20
    const band = (color: number, thickness: number, inset: number) => {
      for (let i = 0; i < steps; i++) {
        const f0 = i / steps
        const f1 = (i + 1) / steps
        const a0 = head - turn * span * (1 - f0)
        const a1 = head - turn * span * (1 - f1)
        const outer = SWEEP_RADIUS - inset
        const w0 = thickness * f0 ** 0.8
        const w1 = thickness * f1 ** 0.8
        const quad = [
          pointAt(a0, outer),
          pointAt(a1, outer),
          pointAt(a1, outer - w1),
          pointAt(a0, outer - w0)
        ].map(({ x, y }) => vector(x, y))
        const layer = Math.sin((a0 + a1) / 2) < 0 ? back : front
        layer.fillStyle(color, 1).fillPoints(quad, true)
      }
    }
    const thickness = SWEEP_THICKNESS * (1 - closing * 0.6)
    band(RIM, thickness + 4, -2)
    band(LEAF, thickness, 0)
    band(MINT, thickness * 0.66, 2)
    band(WHITE, thickness * 0.28, 4)

    if (t >= SWEEP) return
    const opened = Easing.Cubic.Out(clamp01(t / SWEEP_OPEN))
    const forehead = getForehead(caster, cell, aim)
    const hub = pointAt(head, 22)
    const base = {
      x: Phaser.Math.Linear(forehead.x, hub.x, opened),
      y: Phaser.Math.Linear(forehead.y, hub.y, opened)
    }
    const tip = pointAt(head, SWEEP_RADIUS + 8)
    drawBlade(
      Math.sin(head) < 0 ? back : front,
      base,
      Math.atan2(tip.y - base.y, tip.x - base.x),
      Math.hypot(tip.x - base.x, tip.y - base.y),
      15
    )
  }

  /** Splinters of the blade's light flowing back into the caster. */
  function drawHeal(t: number) {
    if (!arrivals.length) return
    const anchors = getPokemonAnchors(caster, cell)
    const end = { x: anchors.x, y: anchors.center }
    for (const { motes } of victims) {
      for (const mote of motes) {
        const p = (t - mote.start) / HEAL_TRAVEL
        if (p < 0 || p >= 1) continue
        const dx = end.x - mote.from.x
        const dy = end.y - mote.from.y
        const length = Math.hypot(dx, dy) || 1
        const path = {
          start: mote.from,
          control: {
            x: mote.from.x + dx * 0.4 - (dy / length) * mote.sway,
            y: mote.from.y + dy * 0.4 + (dx / length) * mote.sway - 12
          },
          end
        }
        const u = Easing.Quadratic.In(p)
        const point = getQuadraticBezierPoint(path, u)
        const next = getQuadraticBezierPoint(path, Math.min(1, u + 0.05))
        const scale = clamp01(p / 0.2) * (1 - 0.35 * p)
        drawSplinter(
          front,
          point.x,
          point.y,
          Math.atan2(next.y - point.y, next.x - point.x),
          24 * scale,
          11 * scale,
          GREEN_SPLINTER
        )
      }
    }
    if (!caster?.active) return
    const glow = arrivals.reduce((level, at) => {
      const age = t - at
      if (age < -30) return level
      return Math.max(
        level,
        age < 0
          ? 1 + age / 30
          : 1 - Easing.Quadratic.In(clamp01(age / HEAL_GLOW))
      )
    }, 0)
    syncPokemonRims(rims, caster.sprite, glow * caster.sprite.alpha)
  }
}

/** Sacred Sword of the Grasslands: the dash of every cast, or its third-cast slash. */
export const sacredSwordGrassAnimation: AbilityAnimation = (args) => {
  if (!isBoardCell(args.positionX, args.positionY)) return
  if (args.data?.slash) slashAnimation(args)
  else dashAnimation(args)
}
