import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonRims,
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getCastCells,
  getFlashLevel,
  getImpactCells,
  getPokemonAnchors,
  getSpriteFrameTimes,
  isBoardCellObject,
  POKEMON_SHADOW_Y_OFFSET,
  syncPokemonRims,
  syncPokemonTintOverlay
} from "./helpers"
import { fillPixelRing } from "./terrain-pulse"
import { fillPixelPolygon } from "./torn-flames"

const { FloatBetween, Linear } = Phaser.Math
const { Cubic, Quadratic } = Phaser.Math.Easing

// Galarian Zapdos's Shoot sprite at natural speed: it leaps back, glowing, then
// dives onto its target at full stretch on frame 6. Caster cues are written for
// a strike at CONTACT and follow the sprite when it is compressed.
const SPRITE_DURATION = 30 * DURATION_UNIT_MS
const SPRITE_STRIKE = 14 * DURATION_UNIT_MS
const CONTACT = 280
// The cast tween starts one 60 Hz frame after the sprite.
const FRAME_DELAY = 1000 / 60

// Charge: torn golden blades sweep around the caster, needles of light reach it.
const BLADE_TURN = 0.028
const BLADE_SPAN = 2.3
const BLADE_STEPS = 16
const BLADE_GROW = 50
const BLADE_FADE = [120, 185]
const NEEDLE_COUNT = 9
const NEEDLE_LIFE = 90
const GLOW_FADE = [300, 380]

// Leap of the caster up to its target, then back to its cell before its sprite
// ends. Only its image and its shadow leave the cell, as in a melee attack.
const LEAP_START = 165
const LEAP_BACK = 420
const LEAP_END = 595
const LEAP_HEIGHT = 20
const LEAP_BACK_HEIGHT = 14
/** Distance kept with the cell of the target, for Zapdos not to cover it. */
const LEAP_GAP = 70

// Bolt from the caster to its target: jumps over the caster, then dives.
const BOLT_START = 160
const BOLT_RETRACT = 120
const BOLT_WIDTH = [8, 8, 11, 10, 9, 9]
// Joints of a sideways kick: share of the way, then px above it.
const SIDE_BOLT = [
  [0, 0],
  [0.34, 16],
  [0.12, 76],
  [0.7, 48],
  [0.52, 32],
  [1, 0]
]
// Joints of a kick going straight up or down: share of the way, then px aside.
const STRAIGHT_BOLT = [
  [0, 0],
  [0.24, 42],
  [0.36, -36],
  [0.62, 40],
  [0.74, -20],
  [1, 0]
]
/** Length over which a bolt thins out at both ends. */
const BOLT_TIP = 26

// Push: the target is held until the kick lands, then thrown to its new cell.
const HIT_STOP = 45
/** Time left to an enemy to join the cell it has reached during its push. */
const CATCH_UP = 260
const TRAIL_LAG = 130
const TRAIL_JOINT = 30
const TRAIL_WIDTH = 6

// Foot of the kick: comes at the head of the bolt, is stamped on the target,
// follows through then shrinks, sooner when it hides a target that stays there.
const FOOT_SIZE = 80
const FOOT_RIDE = 50
const FOOT_STAMP = 60
const FOOT_FOLLOW = 20
const FOOT_FADE = 50
const FOOT_LIFE = 230
const FOOT_BLOCKED_LIFE = 120
const FOOT_TILT = 0.35

const BURST_OPEN = 95
const BURST_LIFE = 300
const RING_LIFE = 230
const RING_ARCS = 7
const PUFF_LIFE = 400
const TINT_END = 300

// Galarian Zapdos's glowing plumage, with the red of fighting auto attacks.
const RED = 0xf33218
const ORANGE = 0xf7831a
const GOLD = 0xf5b41b
const YELLOW = 0xf9d65b
const WHITE = 0xffffff
const PALE_GOLD = 0xffdf9a
const DARK_RED = 0x5e1212
const RUST = 0xd2501a
const DUST = 0xcdb887

const BOLT_LAYERS = [
  { color: RED, scale: 1, grow: 4 },
  { color: GOLD, scale: 1, grow: 0 },
  { color: YELLOW, scale: 0.62, grow: 0 },
  { color: WHITE, scale: 0.3, grow: 0 }
] as const

const BURST_LAYERS = [
  { color: RED, scale: 1, grow: 3 },
  { color: ORANGE, scale: 0.94, grow: 0 },
  { color: YELLOW, scale: 0.72, grow: 0 },
  { color: WHITE, scale: 0.46, grow: 0 }
] as const

const FOOT_LAYERS = [
  { color: WHITE, scale: 1, grow: 5 },
  { color: PALE_GOLD, scale: 1, grow: 2 },
  { color: DARK_RED, scale: 1, grow: 1 },
  { color: RUST, scale: 1, grow: -5 }
] as const

type Layer = { color: number; scale: number; grow: number }

type Point = { x: number; y: number }

/** Joint of a bolt, `half` being its half width. */
type Joint = Point & { half: number }

/**
 * Print of Zapdos's foot after Blaze Kick's: an arched pad made of a dome and
 * two lobes, then three detached toes. Toes up, [x, y, half width] for a size of 1.
 */
const FOOT: Joint[][] = [
  [
    [0, 0.07, 0.09],
    [0, 0.12, 0.15],
    [0, 0.2, 0.19],
    [0, 0.34, 0.2]
  ],
  ...[-1, 1].map((side) => [
    [side * 0.08, 0.14, 0.08],
    [side * 0.16, 0.24, 0.13],
    [side * 0.22, 0.34, 0.12],
    [side * 0.25, 0.43, 0.07]
  ]),
  [
    [0, -0.5, 0],
    [0, -0.4, 0.075],
    [0, -0.28, 0.125],
    [0, -0.18, 0.125],
    [0, -0.11, 0.07]
  ],
  ...[-1, 1].map((side) => [
    [side * 0.42, -0.24, 0],
    [side * 0.4, -0.15, 0.07],
    [side * 0.37, -0.05, 0.11],
    [side * 0.33, 0.03, 0.06]
  ])
].map((joints) => joints.map(([x, y, half]) => ({ x, y, half })))

/** Part of a bolt between two fractions of its length, thinning out at its ends. */
function sliceBolt(joints: readonly Joint[], from: number, to: number) {
  const distances = [0]
  for (let i = 1; i < joints.length; i++) {
    const { x, y } = joints[i - 1]
    distances.push(
      distances[i - 1] + Math.hypot(joints[i].x - x, joints[i].y - y)
    )
  }
  const total = distances[distances.length - 1]
  const start = from * total
  const end = to * total
  const tip = Math.min(BOLT_TIP, (end - start) / 2)
  if (tip < 2) return []
  const cuts = [
    start,
    start + tip,
    ...distances.filter((distance) => distance > start && distance < end),
    end - tip,
    end
  ].sort((a, b) => a - b)
  return cuts
    .filter((distance, i) => i === 0 || distance - cuts[i - 1] > 1)
    .map((distance): Joint => {
      const next = Math.max(
        1,
        distances.findIndex((at) => at >= distance)
      )
      const a = joints[next - 1]
      const b = joints[next]
      const t =
        (distance - distances[next - 1]) /
        (distances[next] - distances[next - 1] || 1)
      const thinning = Math.min(distance - start, end - distance) / tip
      return {
        x: Linear(a.x, b.x, t),
        y: Linear(a.y, b.y, t),
        half: Linear(a.half, b.half, t) * clamp01(thinning)
      }
    })
}

/** Bolt with sharp corners, pointed at both ends. */
function drawBolt(
  graphics: GameObjects.Graphics,
  joints: readonly Joint[],
  size = 1,
  layers: readonly Layer[] = BOLT_LAYERS
) {
  if (joints.length < 2 || size <= 0) return
  const last = joints.length - 1
  const directions = joints.slice(1).map((joint, i) => {
    const length = Math.hypot(joint.x - joints[i].x, joint.y - joints[i].y) || 1
    return {
      x: (joint.x - joints[i].x) / length,
      y: (joint.y - joints[i].y) / length
    }
  })
  for (const { color, scale, grow } of layers) {
    const edges = joints.map((joint, i) => {
      const before = directions[Math.max(0, i - 1)]
      const after = directions[Math.min(last - 1, i)]
      const half = Math.max(0, joint.half * scale + grow) * size
      // Miter of the corner, limited where the bolt turns back on itself.
      const nx = -(before.y + after.y)
      const ny = before.x + after.x
      const length = Math.hypot(nx, ny) || 1
      const facing = (nx * -after.y + ny * after.x) / length
      const reach = half / Math.max(0.38, facing)
      const x = (nx / length) * reach
      const y = (ny / length) * reach
      // The outline goes around the tips.
      const tip = i === 0 ? -grow : i === last ? grow : 0
      const center = {
        x: joint.x + after.x * tip * size,
        y: joint.y + after.y * tip * size
      }
      return [
        { x: center.x + x, y: center.y + y },
        { x: center.x - x, y: center.y - y }
      ]
    })
    for (let i = 0; i < last; i++) {
      const [left, right] = edges[i]
      const [nextLeft, nextRight] = edges[i + 1]
      fillPixelPolygon(graphics, [left, nextLeft, nextRight, right], color)
    }
  }
}

type Spike = { angle: number; length: number; width: number }

type Burst = { center: Point; radius: number; spikes: Spike[] }

/** `angle` is the way of the kick, toward which the longest spikes are thrown. */
function createBurst(
  center: Point,
  radius: number,
  count: number,
  angle: number
): Burst {
  return {
    center,
    radius,
    spikes: Array.from({ length: count }, (_, i) => {
      const spread = ((i + FloatBetween(-0.28, 0.28)) / count) * Math.PI * 2
      return {
        angle: angle + spread,
        length:
          (i % 2 ? FloatBetween(0.55, 0.72) : FloatBetween(0.86, 1)) *
          (1 + 0.35 * Math.cos(spread)),
        width: FloatBetween(0.15, 0.2)
      }
    })
  }
}

/** Uneven star, which opens from its center into needles flying outward. */
function drawBurst(graphics: GameObjects.Graphics, burst: Burst, age: number) {
  if (age < 0 || age >= BURST_LIFE) return
  const { center, radius, spikes } = burst
  const grow = 0.55 + 0.45 * Cubic.Out(clamp01(age / 50))
  const open = clamp01((age - BURST_OPEN) / (BURST_LIFE - BURST_OPEN))
  const flash = 1 - clamp01(age / 70)
  for (const { color, scale, grow: outline } of BURST_LAYERS) {
    // Needles too thin for their red outline.
    if (color === RED && open > 0.3) continue
    // The heart of the star is white at first.
    const heart = color === WHITE ? scale + 0.3 * flash : scale
    if (open === 0) {
      fillPixelRing(
        graphics,
        center.x,
        center.y,
        radius * 0.44 * heart * grow + outline,
        radius * 0.44 * heart * grow + outline,
        radius,
        color
      )
    }
    for (const spike of spikes) {
      const cos = Math.cos(spike.angle)
      const sin = Math.sin(spike.angle)
      const reach = radius * spike.length * grow
      const inner = open > 0 ? reach * (0.3 + 0.85 * Cubic.Out(open)) : 0
      const outer = reach * (1 + 0.3 * Cubic.Out(open))
      const middle = Linear(inner, outer, 0.25)
      const half =
        radius * spike.width * (1 - open) * (open > 0 ? scale : heart) +
        outline * (1 - open)
      const length = (outer - inner) * scale + outline
      const at = (along: number, across: number) => ({
        x: center.x + cos * along - sin * across,
        y: center.y + sin * along + cos * across
      })
      fillPixelPolygon(
        graphics,
        [
          at(inner - outline, 0),
          at(middle, half),
          at(inner + length, 0),
          at(middle, -half)
        ],
        color
      )
    }
  }
}

/**
 * Foot growing until its contact at the age 0, then stamped on `center`. It leans
 * along the kick and follows a target pushed by `push` px.
 */
function drawFoot(
  graphics: GameObjects.Graphics,
  center: Point,
  aim: Point,
  push: number,
  age: number
) {
  const end = push > 0 ? FOOT_LIFE : FOOT_BLOCKED_LIFE
  if (age <= -FOOT_RIDE || age >= end) return
  const ride = Quadratic.In(clamp01(1 + age / FOOT_RIDE))
  const stamp = 1 - Cubic.Out(clamp01(age / FOOT_STAMP))
  const fade = clamp01(1 - (end - age) / FOOT_FADE)
  const size =
    FOOT_SIZE *
    (age < 0 ? Linear(0.35, 1.4, ride) : 1 + 0.4 * stamp - 0.5 * fade)
  const follow = Math.min(FOOT_FOLLOW, push)
  const advance = follow * Cubic.Out(clamp01((age - HIT_STOP) / 150))
  const cos = Math.cos(aim.x * FOOT_TILT)
  const sin = Math.sin(aim.x * FOOT_TILT)
  const parts = FOOT.map((joints) =>
    joints.map(({ x, y, half }) => ({
      x: center.x + aim.x * advance + (x * cos - y * sin) * size,
      y: center.y + aim.y * advance + (x * sin + y * cos) * size,
      half: half * size
    }))
  )
  // Layer by layer: the outline of a toe never covers the pad.
  for (const layer of FOOT_LAYERS) {
    for (const part of parts) drawBolt(graphics, part, 1, [layer])
  }
}

type Puff = {
  delay: number
  angle: number
  from: number
  to: number
  size: number
  phase: number
}

/** Clumps of dust leaving a point at the given angles. */
function createPuffs(
  reach: number,
  scale: number,
  angles: readonly number[]
): Puff[] {
  return angles.flatMap((angle) => {
    const delay = FloatBetween(0, 40)
    const to = reach * FloatBetween(0.8, 1.15)
    const size = FloatBetween(15, 20) * scale
    // The smaller puffs stay stuck to the big one of their clump.
    return [
      [0, 1, 1],
      [0.42, 0.86, 0.68],
      [-0.36, 1.12, 0.55]
    ].map(([turn, far, share]) => ({
      delay: delay + FloatBetween(0, 20),
      angle: angle + turn + FloatBetween(-0.1, 0.1),
      from: to * far * 0.4,
      to: to * far,
      size: size * share,
      phase: FloatBetween(0, 6)
    }))
  })
}

function drawPuff(
  behind: GameObjects.Graphics,
  front: GameObjects.Graphics,
  ground: Point,
  puff: Puff,
  age: number
) {
  const life = (age - puff.delay) / PUFF_LIFE
  if (life <= 0 || life >= 1) return
  const distance = Linear(puff.from, puff.to, Cubic.Out(life))
  const size = puff.size * Math.min(1, 0.5 + life * 4) * (1 - Cubic.In(life))
  if (size < 5) return
  const depth = Math.sin(puff.angle)
  drawSmokeCloud(
    depth < 0 ? behind : front,
    ground.x + Math.cos(puff.angle) * distance,
    ground.y +
      depth * distance * GROUND_EFFECT_HEIGHT_RATIO -
      size * 0.5 -
      10 * life,
    size,
    size * 0.82,
    DUST,
    0.9,
    puff.phase + life * 3
  )
}

/** Ring of the contact on the ground, breaking into arcs that shorten as it grows. */
function drawShockwave(
  graphics: GameObjects.Graphics,
  ground: Point,
  turn: number,
  progress: number
) {
  if (progress <= 0 || progress >= 1) return
  const radius = Linear(20, 74, Quadratic.Out(progress))
  const steps = 5
  for (let arc = 0; arc < RING_ARCS; arc++) {
    const middle = turn + ((arc + (arc % 2) * 0.3) / RING_ARCS) * Math.PI * 2
    const span =
      ((Math.PI * 2.5) / RING_ARCS) * (1 - Quadratic.In(progress)) * 0.5
    for (const [color, half, grow] of [
      [RED, 5, 2],
      [ORANGE, 5, 0],
      [YELLOW, 2, 0]
    ]) {
      const at = (step: number, side: number) => {
        const share = step / steps
        const angle = middle + (share * 2 - 1) * span
        const width = half * Math.sin(Math.PI * Linear(0.12, 0.88, share))
        const along = radius + side * (width * (1 - 0.5 * progress) + grow)
        return {
          x: ground.x + Math.cos(angle) * along,
          y: ground.y + Math.sin(angle) * along * GROUND_EFFECT_HEIGHT_RATIO
        }
      }
      const edge = Array.from({ length: steps + 1 }, (_, step) => step)
      fillPixelPolygon(
        graphics,
        [
          ...edge.map((step) => at(step, 1)),
          ...edge.reverse().map((step) => at(step, -1))
        ],
        color
      )
    }
  }
}

/** Torn blade of light sweeping around the caster, half behind it. */
type Blade = {
  phase: number
  tilt: number
  /** Uneven width of the blade, from its head to its tail. */
  teeth: number[]
}

function drawBlade(
  behind: GameObjects.Graphics,
  front: GameObjects.Graphics,
  center: Point,
  blade: Blade,
  time: number
) {
  const size =
    clamp01(time / BLADE_GROW) *
    (1 - clamp01((time - BLADE_FADE[0]) / (BLADE_FADE[1] - BLADE_FADE[0])))
  if (size <= 0) return
  const head = blade.phase + time * BLADE_TURN
  const radius = Linear(60, 40, Quadratic.In(clamp01(time / BLADE_FADE[1])))
  const cos = Math.cos(blade.tilt)
  const sin = Math.sin(blade.tilt)
  const at = (step: number, offset: number) => {
    const angle = head - (step / BLADE_STEPS) * BLADE_SPAN
    const x = Math.cos(angle) * (radius + offset)
    const y = Math.sin(angle) * (radius + offset) * 0.52
    return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos }
  }
  const isFront = (step: number) =>
    Math.sin(head - ((step + 0.5) / BLADE_STEPS) * BLADE_SPAN) > 0
  // Widest behind its head, with a torn outer edge, thinning out along its tail.
  const widths = blade.teeth.map(
    (tooth, step) =>
      Math.sin(Math.PI * (step / BLADE_STEPS) ** 0.5) * size * tooth
  )
  for (const [color, share, grow] of [
    [RED, 1, 2],
    [GOLD, 1, 0],
    [YELLOW, 0.55, 0]
  ] as const) {
    for (let step = 0; step < BLADE_STEPS; step++) {
      const outer = (at: number) => widths[at] * 17 * share + grow * size
      const inner = (at: number) =>
        -Math.min(7, widths[at] * 8) * share - grow * size
      fillPixelPolygon(
        isFront(step) ? front : behind,
        [
          at(step, outer(step)),
          at(step + 1, outer(step + 1)),
          at(step + 1, inner(step + 1)),
          at(step, inner(step))
        ],
        color
      )
    }
  }
}

type Needle = { start: number; angle: number; from: number; length: number }

function drawNeedle(
  graphics: GameObjects.Graphics,
  center: Point,
  needle: Needle,
  time: number
) {
  const life = (time - needle.start) / NEEDLE_LIFE
  if (life <= 0 || life >= 1) return
  const distance = Linear(needle.from, 20, Quadratic.In(life))
  const half = 3.4 * (1 - 0.5 * life)
  const cos = Math.cos(needle.angle)
  const sin = Math.sin(needle.angle)
  for (const [color, scale, grow] of [
    [ORANGE, 1, 1.6],
    [YELLOW, 1, 0],
    [WHITE, 0.45, 0]
  ] as const) {
    const at = (along: number, across: number) => ({
      x: center.x + cos * along - sin * across,
      y: center.y + (sin * along + cos * across) * 0.85
    })
    fillPixelPolygon(
      graphics,
      [
        at(distance - grow, 0),
        at(distance + needle.length * 0.3, half * scale + grow),
        at(distance + needle.length * (0.3 + 0.7 * scale) + grow, 0),
        at(distance + needle.length * 0.3, -half * scale - grow)
      ],
      color
    )
  }
}

/**
 * Moves the image and the shadow of the caster to `strike`, reached at CONTACT,
 * then back onto its cell, even if it walks meanwhile.
 */
function createLeap(caster: PokemonSprite | undefined, strike: Point) {
  let from: Point | undefined
  let last: Point = { x: 0, y: 0 }
  let isOver = false

  const place = (caster: PokemonSprite, offset: Point, height: number) => {
    last = { x: offset.x, y: offset.y - height }
    caster.sprite.setPosition(last.x, last.y)
    caster.shadow?.setPosition(offset.x, offset.y + POKEMON_SHADOW_Y_OFFSET)
  }
  // An auto attack moves the image too: it then owns its position.
  const isTakenOver = ({ sprite }: PokemonSprite) =>
    from !== undefined && (sprite.x !== last.x || sprite.y !== last.y)

  return {
    update(time: number) {
      if (isOver || time < LEAP_START || !caster?.active) return
      const { scene, sprite, shadow, x, y } = caster
      if (isTakenOver(caster)) {
        isOver = true
        return
      }
      if (!from) {
        // May still come back from an auto attack.
        for (const part of [sprite, shadow]) {
          if (part) scene.tweens.killTweensOf(part)
        }
        from = { x: x + sprite.x, y: y + sprite.y }
      }
      const go = Quadratic.In(
        clamp01((time - LEAP_START) / (CONTACT - LEAP_START))
      )
      const back = Quadratic.InOut(
        clamp01((time - LEAP_BACK) / (LEAP_END - LEAP_BACK))
      )
      place(
        caster,
        {
          x: (Linear(from.x, strike.x, go) - x) * (1 - back),
          y: (Linear(from.y, strike.y, go) - y) * (1 - back)
        },
        LEAP_HEIGHT * Math.sin(Math.PI * go) +
          LEAP_BACK_HEIGHT * Math.sin(Math.PI * back)
      )
      isOver = back === 1
    },
    destroy() {
      if (isOver || !from || !caster?.active || isTakenOver(caster)) return
      place(caster, { x: 0, y: 0 }, 0)
    }
  }
}

/**
 * The server moves the enemies at the cast: holds one in place until `launch`,
 * then throws it, fast then slowing down, within `duration`. An enemy can walk
 * back, or be KO'd, before the kick lands: with a `landing`, it is thrown there
 * all the same, then catches up with its cell.
 */
function createThrow(
  pokemon: PokemonSprite | undefined,
  launch: number,
  duration: number,
  landing?: Point
) {
  let heldSpeed: number | undefined
  let destination: Point | undefined
  let lastCell = ""
  let isOver = false

  const getUnits = (pokemon: PokemonSprite) => [
    pokemon,
    ...(pokemon.troopers ?? [])
  ]
  const setSpeed = (pokemon: PokemonSprite, speed: number) => {
    for (const unit of getUnits(pokemon)) unit.moveManager.setSpeed(speed)
  }
  const send = (pokemon: PokemonSprite, to: Point) => {
    const { x, y } = pokemon
    for (const unit of getUnits(pokemon)) {
      unit.moveManager.moveTo(to.x + unit.x - x, to.y + unit.y - y)
    }
  }
  const catchUp = (pokemon: PokemonSprite) => {
    const isAlive = !pokemon.lifebar || pokemon.lifebar.hp > 0
    const [x, y] = transformEntityCoordinates(
      pokemon.positionX,
      pokemon.positionY,
      pokemon.flip
    )
    const distance = Math.hypot(x - pokemon.x, y - pokemon.y)
    if (!isAlive || distance < 1) return
    setSpeed(pokemon, (distance * 1000) / CATCH_UP)
    send(pokemon, { x, y })
  }

  return {
    update(time: number) {
      if (isOver || !pokemon?.active) return
      const { moveManager, positionX, positionY, flip } = pokemon
      if (time < launch) {
        if (!moveManager.isRunning) return
        if (moveManager.speed > 0) heldSpeed = moveManager.speed
        setSpeed(pokemon, 0)
        return
      }
      const cell = `${positionX},${positionY}`
      if (!destination) {
        if (!landing && !moveManager.isRunning) {
          isOver = true
          return
        }
        const [x, y] = transformEntityCoordinates(positionX, positionY, flip)
        destination = landing ?? { x, y }
        send(pokemon, destination)
      } else if (!moveManager.isRunning) {
        isOver = true
        if (landing) catchUp(pokemon)
        return
      } else if (cell !== lastCell) {
        // Another move has started: without a landing, the enemy is free again.
        isOver = !landing
        if (isOver) return
        send(pokemon, destination)
      }
      lastCell = cell
      const { x, y } = destination
      const distance = Math.hypot(x - pokemon.x, y - pokemon.y)
      const left = Math.max(FRAME_DELAY, launch + duration - time)
      setSpeed(pokemon, Math.max(120, (distance * 2000) / left))
    },
    destroy() {
      if (isOver || !pokemon?.active) return
      if (landing && destination) catchUp(pokemon)
      else if (heldSpeed !== undefined) setSpeed(pokemon, heldSpeed)
    }
  }
}

/**
 * Golden blades and needles of light gather on the caster, which leaps onto its
 * target behind a zigzag bolt carrying its foot. The target, held until the kick, is thrown to its new
 * cell along a trail of lightning, hitting every enemy on its path.
 */
export const thunderousKickAnimation: AbilityAnimation = (args) => {
  const cells = getCastCells(args)
  if (!cells?.hasTarget) return
  const { scene, pokemonsOnBoard, positionX, positionY, flip } = args
  const { targetX, targetY, data, delay = 0 } = args
  const toPoint = ([x, y]: readonly number[]) => ({ x, y })
  const casterCell = toPoint(cells.caster)
  const targetCell = toPoint(cells.target)
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const target = findPokemonAt(pokemonsOnBoard, targetX, targetY)
  const landingCell: unknown = data?.landing
  const landing = isBoardCellObject(landingCell)
    ? toPoint(transformEntityCoordinates(landingCell.x, landingCell.y, flip))
    : targetCell

  const contact =
    getSpriteFrameTimes(caster, Ability.THUNDEROUS_KICK, SPRITE_DURATION, [
      SPRITE_STRIKE
    ])[0] - FRAME_DELAY

  const reach = Math.hypot(
    targetCell.x - casterCell.x,
    targetCell.y - casterCell.y
  )
  const aim = {
    x: (targetCell.x - casterCell.x) / reach,
    y: (targetCell.y - casterCell.y) / reach
  }
  const aimAngle = Math.atan2(aim.y, aim.x)
  const leapDistance = Math.max(0, reach - LEAP_GAP)
  const leap = createLeap(caster, {
    x: casterCell.x + aim.x * leapDistance,
    y: casterCell.y + aim.y * leapDistance
  })

  // Push of the target, then of every enemy it meets.
  const push = Math.hypot(landing.x - targetCell.x, landing.y - targetCell.y)
  const launch = contact + HIT_STOP
  const pushDuration = Phaser.Math.Clamp(120 + 0.3 * push, 150, 300)
  const getPushProgress = (time: number) =>
    1 - (1 - clamp01((time - launch) / pushDuration)) ** 2
  const landed = launch + pushDuration * 0.75
  const ground = getPokemonAnchors(target, targetCell)
  const end = {
    x: landing.x + ground.x - targetCell.x,
    y: landing.y + ground.y - targetCell.y
  }

  const hits = getImpactCells(data)
    .filter((cell) => cell.x !== targetX || cell.y !== targetY)
    .map((cell) => {
      const fallback = toPoint(transformEntityCoordinates(cell.x, cell.y, flip))
      const pokemon = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
      const distance = Math.hypot(
        fallback.x - targetCell.x,
        fallback.y - targetCell.y
      )
      // The body of the target touches the enemy before its center does; one
      // that stops the target is hit as it arrives, before it fully settles.
      const share = Phaser.Math.Clamp((distance - 30) / (push || 1), 0, 0.94)
      const start =
        push > 0 ? launch + pushDuration * (1 - Math.sqrt(1 - share)) : launch
      return {
        pokemon,
        fallback,
        start,
        throw: createThrow(pokemon, start, 160),
        tint: addPokemonTintOverlay(scene, pokemon, YELLOW),
        burst: undefined as Burst | undefined
      }
    })

  const needles: Needle[] = Array.from({ length: NEEDLE_COUNT }, (_, i) => ({
    start: (i % 3) * 32 + FloatBetween(0, 14),
    angle: (i / NEEDLE_COUNT) * Math.PI * 2 * 4 + FloatBetween(-0.25, 0.25),
    from: FloatBetween(70, 88),
    length: FloatBetween(22, 32)
  }))
  const blades: Blade[] = [0, 1].map((i) => ({
    phase: i * Math.PI + FloatBetween(-0.3, 0.3),
    tilt: i ? -0.42 : 0.34,
    teeth: Array.from({ length: BLADE_STEPS + 1 }, (_, step) =>
      step % 3 === 1 ? FloatBetween(1, 1.3) : FloatBetween(0.45, 0.8)
    )
  }))
  // Kicked up on both sides of the kick, more of it backward.
  const puffs = createPuffs(
    54,
    1,
    [-2.5, -1.35, 1.2, 2.35].map(
      (turn) => aimAngle + turn + FloatBetween(-0.25, 0.25)
    )
  )
  const brakePuffs = createPuffs(
    40,
    0.7,
    [-1.1, 0, 1.1].map((turn) => aimAngle + turn + FloatBetween(-0.2, 0.2))
  )
  const ringTurn = FloatBetween(0, Math.PI)

  // Ground trail: uneven joints on alternate sides, one every TRAIL_JOINT px or so.
  const trailJoints = Math.max(3, Math.round(push / TRAIL_JOINT))
  const trail: Joint[] = Array.from({ length: trailJoints + 1 }, (_, i) => {
    const isEnd = i === 0 || i === trailJoints
    const t = (i + (isEnd ? 0 : FloatBetween(-0.36, 0.36))) / trailJoints
    const side = isEnd ? 0 : (i % 2 ? 1 : -1) * FloatBetween(5, 19)
    return {
      x: Linear(ground.x, end.x, t) - aim.y * side,
      y: Linear(ground.y, end.y, t) - 6 + aim.x * side,
      half: TRAIL_WIDTH * FloatBetween(0.75, 1.3)
    }
  })

  const rims = addPokemonRims(scene, caster, [
    { tint: RED, radius: 6, alpha: 0.45 },
    { tint: GOLD, radius: 3.5, alpha: 0.9 }
  ])
  const tint = addPokemonTintOverlay(scene, target, YELLOW)
  const targetThrow = createThrow(
    target,
    launch,
    pushDuration,
    push > 0 ? landing : undefined
  )
  let bolt: Joint[] | undefined
  let burst: Burst | undefined

  const [below, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: Math.max(landed, contact) + 420,
    delay,
    companions: [
      tint,
      leap,
      targetThrow,
      ...rims.map((rim) => rim.overlay),
      ...hits.flatMap((hit) => [hit.tint, hit.throw])
    ],
    onUpdate: (time) => {
      const casterTime = (time * CONTACT) / contact
      leap.update(casterTime)
      targetThrow.update(time)
      for (const hit of hits) hit.throw.update(time)
      drawCharge(casterTime)
      drawKick(casterTime, time - contact)
      if (time >= contact) drawContact(time - contact)
      if (push > 0) drawPush(time)
      for (const hit of hits) drawHit(hit, time - hit.start)
    }
  })

  function drawCharge(time: number) {
    if (caster && !caster.active) return
    if (caster) {
      const fade = (time - GLOW_FADE[0]) / (GLOW_FADE[1] - GLOW_FADE[0])
      syncPokemonRims(
        rims,
        caster.sprite,
        clamp01(time / 70) * (1 - clamp01(fade)) * caster.sprite.alpha,
        (rim) => rim.radius * (1 + 0.25 * Math.sin(time / 22 + rim.angle * 3))
      )
    }
    if (time >= BLADE_FADE[1]) return
    const anchors = getPokemonAnchors(caster, casterCell)
    const center = { x: anchors.x, y: anchors.center }
    for (const blade of blades) drawBlade(below, front, center, blade, time)
    for (const needle of needles) drawNeedle(front, center, needle, time)
  }

  function drawKick(time: number, sinceContact: number) {
    if (time < BOLT_START || sinceContact >= BOLT_RETRACT) return
    if (!bolt) {
      const from = getPokemonAnchors(caster, casterCell)
      const to = getPokemonAnchors(target, targetCell)
      const sideways = Math.abs(aim.x)
      // Across the kick, upward unless it goes straight up or down.
      const across =
        aim.x < 0 ? { x: -aim.y, y: aim.x } : { x: aim.y, y: -aim.x }
      bolt = SIDE_BOLT.map(([sideAlong, rise], i) => {
        const [straightAlong, swing] = STRAIGHT_BOLT[i]
        const along = Linear(straightAlong, sideAlong, sideways)
        const side = Linear(swing, rise, sideways)
        return {
          x: Linear(from.x, to.x, along) + across.x * side,
          y: Linear(from.center, to.center, along) + across.y * side,
          half: BOLT_WIDTH[i]
        }
      })
    }
    const head = clamp01((time - BOLT_START) / (CONTACT - BOLT_START)) ** 1.25
    const tail = Quadratic.InOut(clamp01(sinceContact / BOLT_RETRACT))
    const joints = sliceBolt(bolt, tail, head)
    drawBolt(front, joints, 1 - 0.4 * tail)
    const tip = joints.at(-1)
    if (sinceContact < 0 && tip) drawFoot(front, tip, aim, push, time - CONTACT)
  }

  function drawContact(age: number) {
    if (!burst) {
      const body = getPokemonAnchors(target, targetCell)
      burst = createBurst({ x: body.x, y: body.center + 4 }, 54, 11, aimAngle)
    }
    if (target?.active) {
      syncPokemonTintOverlay(
        tint,
        target.sprite,
        0.8 * getFlashLevel(age, 30, TINT_END, 90) * target.sprite.alpha
      )
    }
    drawShockwave(below, ground, ringTurn, (age - 20) / RING_LIFE)
    for (const puff of puffs) drawPuff(below, front, ground, puff, age)
    drawBurst(front, burst, age)
    drawFoot(front, burst.center, aim, push, age)
  }

  function drawPush(time: number) {
    const head = getPushProgress(time)
    const tail = getPushProgress(time - TRAIL_LAG)
    if (head > 0 && tail < 1)
      drawBolt(below, sliceBolt(trail, tail, head), 1 - 0.3 * tail)
    for (const puff of brakePuffs)
      drawPuff(below, below, end, puff, time - landed)
  }

  function drawHit(hit: (typeof hits)[number], age: number) {
    if (age < 0) return
    if (!hit.burst) {
      const body = getPokemonAnchors(hit.pokemon, hit.fallback)
      hit.burst = createBurst({ x: body.x, y: body.center }, 32, 7, aimAngle)
    }
    if (hit.pokemon?.active) {
      syncPokemonTintOverlay(
        hit.tint,
        hit.pokemon.sprite,
        0.7 * getFlashLevel(age, 30, 220, 70) * hit.pokemon.sprite.alpha
      )
    }
    drawBurst(front, hit.burst, age)
  }
}
