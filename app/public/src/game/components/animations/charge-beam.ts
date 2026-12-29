import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import { XURKITREE_SPARK_PALETTE } from "../auto-attack-projectiles/electric"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  findPokemonAt,
  getCastCells,
  getFlashLevel,
  getImpactCells,
  getPokemonAnchors,
  getSpriteFrameTimes,
  syncPokemonTintOverlay
} from "./helpers"
import { fillPixelPolygon } from "./torn-flames"

// Damage is applied at the cast. The beam leaves when Xurkitree's sprite starts
// its own discharge (Shock frame 1); every later time counts from there.
const SHOCK_DURATION = 20 * DURATION_UNIT_MS
const SHOCK_DISCHARGE = 8 * DURATION_UNIT_MS
const DEFAULT_RELEASE = 220
// The cast tween starts one 60 Hz frame after the sprite.
const FRAME_DELAY = 1000 / 60
// In battle the sprite can start its animation later than the cast event.
const MAX_LATE = 100
const TRAVEL = 60
const JUMP = 50
const CUT = 290
const CUT_STAGGER = 30
const DRAIN = 70
const BURST_DURATION = 340
// Lightning is struck again with another shape at this interval.
const RESHAPE = 50

const MAX_VICTIMS = 3
const FOLLOW_REACH = CELL_WIDTH * 1.2
/** Beam half widths, thinner after each jump. */
const BEAM_HALF = [7, 6, 5]
const BALL_RADIUS = [13, 12, 11]
const BEAM_STEP = 12
const ARC_STEP = 10
/** Where lightning winds around a beam, from its start to its end. */
const WINDINGS = [0.15, 0.85, 0.5]
/** Shorter beams only have room for two of them. */
const LONG_BEAM = 130
/** Clears the ball the beam leaves from. */
const ARC_START = 16

// Colors of Xurkitree's sprite: the pale cyan and cable grey its auto attack also
// uses, and the white and shade of its own discharge.
const toColor = (hex: string) =>
  Phaser.Display.Color.HexStringToColor(hex).color
const PALE = toColor(XURKITREE_SPARK_PALETTE.C)
const EDGE = toColor(XURKITREE_SPARK_PALETTE.G)
const WHITE = 0xffffff
const SHADE = 0x8ac1be

type Point = { x: number; y: number }
/** Points of a shape, `grow` px larger on every side (smaller below 0). */
type Shape = (grow: number) => Point[]

const random = Phaser.Math.FloatBetween
const { Quadratic, Cubic } = Phaser.Math.Easing

/** Repeatable random values in [-1, 1], so that a shape holds between strikes. */
function createNoise() {
  const values = Array.from({ length: 211 }, () => random(-1, 1))
  return (index: number) => values[Math.abs(Math.round(index)) % values.length]
}
type Noise = ReturnType<typeof createNoise>

/** Fills every shape layer by layer, so that those touching merge into one. */
function paint(
  graphics: GameObjects.Graphics,
  shapes: Shape[],
  layers: readonly (readonly [color: number, grow: number])[]
) {
  for (const [color, grow] of layers)
    for (const shape of shapes) {
      const points = shape(grow)
      if (points.length > 2) fillPixelPolygon(graphics, points, color)
    }
}
const ENERGY = [
  [EDGE, 3],
  [SHADE, 1.5],
  [PALE, 0],
  [WHITE, -4.5]
] as const

function ball({ x, y }: Point, radius: number): Shape {
  return (grow) => {
    const size = radius + grow
    if (size < 1) return []
    return Array.from({ length: 16 }, (_, index) => {
      const angle = (index / 16) * Math.PI * 2
      return { x: x + Math.cos(angle) * size, y: y + Math.sin(angle) * size }
    })
  }
}

function spike(
  { x, y }: Point,
  angle: number,
  reach: number,
  half: number
): Shape {
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  return (grow) => {
    const width = half + grow * 0.6
    const length = reach + grow * 2
    // An outline alone would linger as a dark dot.
    if (half < 1.5 || reach < 4 || width < 1 || length < 2) return []
    return [
      { x: x - dy * width, y: y + dx * width },
      { x: x + dx * length, y: y + dy * length },
      { x: x + dy * width, y: y - dx * width }
    ]
  }
}

/** Sharp zigzag from `from` to `to`, its joints on alternate sides. */
function getZigzag(
  from: Point,
  to: Point,
  joints: number,
  bend: number,
  noise: Noise,
  seed: number
) {
  const length = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y))
  const dx = (to.x - from.x) / length
  const dy = (to.y - from.y) / length
  return Array.from({ length: joints }, (_, index) => {
    const end = index === 0 || index === joints - 1
    const along = index / (joints - 1) + (end ? 0 : noise(seed + index) * 0.06)
    const across = end
      ? 0
      : (index % 2 ? 1 : -1) * bend * (0.65 + noise(seed + index * 3) * 0.35)
    return {
      x: from.x + dx * length * along - dy * across,
      y: from.y + dy * length * along + dx * across
    }
  })
}

/** Pale cyan lightning with a grey edge; white is left to the beam and balls. */
function drawLightning(
  graphics: GameObjects.Graphics,
  lines: Point[][],
  width = 4
) {
  for (const [color, size] of [
    [EDGE, width + 4],
    [PALE, width]
  ]) {
    for (const points of lines)
      for (let index = 1; index < points.length; index++) {
        const from = points[index - 1]
        const to = points[index]
        const length = Math.hypot(to.x - from.x, to.y - from.y)
        if (length < 0.5) continue
        // Overlaps the next segment to close the joints.
        const dx = (((to.x - from.x) / length) * size) / 2
        const dy = (((to.y - from.y) / length) * size) / 2
        const last = index === points.length - 1
        const end = last ? to : { x: to.x + dx * 0.5, y: to.y + dy * 0.5 }
        fillPixelPolygon(
          graphics,
          last
            ? [
                { x: from.x - dy, y: from.y + dx },
                end,
                { x: from.x + dy, y: from.y - dx }
              ]
            : [
                { x: from.x - dy, y: from.y + dx },
                { x: end.x - dy, y: end.y + dx },
                { x: end.x + dy, y: end.y - dx },
                { x: from.x + dy, y: from.y - dx }
              ],
          color
        )
      }
  }
}

/** Uneven beam covering `tail` to `head` of the way between two points. */
function beam(
  from: Point,
  to: Point,
  tail: number,
  head: number,
  half: number,
  noise: Noise,
  seed: number
): Shape {
  const length = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y))
  const dx = (to.x - from.x) / length
  const dy = (to.y - from.y) / length
  const start = length * tail
  const span = length * head - start
  const count = Math.max(3, Math.ceil(span / BEAM_STEP) + 1)
  return (grow) => {
    if (span < 4) return []
    const left: Point[] = []
    const right: Point[] = []
    for (let index = 0; index < count; index++) {
      const along = start + (span * index) / (count - 1)
      const ends = Math.min(along - start, start + span - along)
      const inside = clamp01(ends / 14)
      const middle = noise(seed + index) * 4 * inside
      // The core keeps an even width under the ragged outline.
      const ragged = grow < 0 ? 0.2 : 0.55
      const side = (offset: number) =>
        Math.max(
          0,
          half *
            (0.5 + 0.5 * inside) *
            (0.95 + noise(seed + offset + index * 7) * ragged) +
            grow
        )
      const x = from.x + dx * along - dy * middle
      const y = from.y + dy * along + dx * middle
      const a = side(31)
      const b = side(67)
      left.push({ x: x - dy * a, y: y + dx * a })
      right.push({ x: x + dy * b, y: y - dx * b })
    }
    return [...left, ...right.reverse()]
  }
}

/**
 * Lightning winding around a stretch of a beam (`place`: 0 at its start, 1 at
 * its end), cut into its parts behind and over it. Every strike takes another stretch and another turn: a full, even
 * helix reads as a rope.
 */
function getWinding(
  from: Point,
  to: Point,
  head: number,
  radius: number,
  place: number,
  noise: Noise,
  seed: number
) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) * head
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  const free = Math.max(0, length - ARC_START)
  const span = Math.min(free, 58 + noise(seed) * 22)
  const start =
    ARC_START + (free - span) * clamp01(place + noise(seed + 1) * 0.25)
  const phase = noise(seed + 2) * Math.PI
  const pace = 0.055 + noise(seed + 3) * 0.02
  const count = Math.floor(span / ARC_STEP)
  const parts: { front: boolean; points: Point[] }[] = []
  if (count < 3) return parts
  for (let index = 0; index <= count; index++) {
    const along = start + (span * index) / count
    const turn = phase + along * pace
    const inside = index === 0 || index === count ? 0.6 : 1
    const across =
      (Math.sin(turn) * radius + noise(seed + index * 5) * 9) * inside
    const point = {
      x: from.x + Math.cos(angle) * along - Math.sin(angle) * across,
      y: from.y + Math.sin(angle) * along + Math.cos(angle) * across
    }
    const front = Math.cos(turn) > 0
    const current = parts[parts.length - 1]
    current?.points.push(point)
    if (!current || current.front !== front)
      parts.push({ front, points: [point] })
  }
  return parts
}

/**
 * Follows a Pokemon's body, read again on every frame: attacks move it away from
 * its cell, by a lunge or in the frames themselves. Keeps the last place once it
 * is gone or dashes away, or the beam would stretch across the board.
 */
function trackBody(pokemon: PokemonSprite | undefined, cell: Point) {
  let last = getPokemonAnchors(undefined, cell)
  return () => {
    const body = pokemon?.active ? getPokemonAnchors(pokemon, last) : last
    if (Math.hypot(body.x - cell.x, body.y - cell.y) < FOLLOW_REACH) last = body
    return last
  }
}

/** Whether Xurkitree's sprite shows its own discharge. */
function isDischarging(caster: PokemonSprite) {
  const frame = /\/Shock\/Anim\/\d+\/(\d+)$/.exec(
    String(caster.sprite?.frame?.name)
  )
  return frame !== null && Number(frame[1]) > 0
}

/** Shards and sparks thrown by a ball when it bursts. */
function createBurst() {
  const turn = random(0, Math.PI * 2)
  return {
    spikes: Array.from({ length: 9 }, (_, index) => ({
      angle: turn + ((index + random(-0.3, 0.3)) / 9) * Math.PI * 2,
      reach: random(24, 42)
    })),
    shards: Array.from({ length: 10 }, (_, index) => ({
      angle: turn + ((index + random(-0.35, 0.35)) / 10) * Math.PI * 2,
      reach: random(30, 48),
      length: random(12, 20),
      lifetime: random(200, 280)
    })),
    sparks: Array.from({ length: 5 }, (_, index) => ({
      angle: turn + ((index + random(0, 1)) / 5) * Math.PI * 2,
      reach: random(24, 44),
      start: random(70, 130)
    }))
  }
}

function drawBurst(
  graphics: GameObjects.Graphics,
  center: Point,
  burst: ReturnType<typeof createBurst>,
  size: number,
  age: number,
  noise: Noise,
  seed: number
) {
  if (age < 0 || age >= BURST_DURATION) return
  const at = (angle: number, distance: number) => ({
    x: center.x + Math.cos(angle) * distance,
    y: center.y + Math.sin(angle) * distance
  })

  // Loose lightning breaking away from the ball.
  const strike = Math.floor(age / RESHAPE)
  if (age > 40 && age < 200)
    drawLightning(
      graphics,
      Array.from({ length: 3 }, (_, index) => {
        const angle = seed + strike * 0.7 + (index * Math.PI * 2) / 3
        const near = (12 + age * 0.12) * size
        return getZigzag(
          at(angle, near),
          at(angle + 0.7, near + 24 * size),
          5,
          6,
          noise,
          seed + strike * 17 + index * 29
        )
      }),
      age < 150 ? 4 : 2
    )

  const shards = burst.shards.flatMap(({ angle, reach, length, lifetime }) => {
    const life = (age - 30) / lifetime
    if (life <= 0 || life >= 1) return []
    const distance = (12 + (reach - 12) * Cubic.Out(life)) * size
    const left = 1 - life * life
    const base = at(angle, distance)
    return [
      spike(base, angle, length * left, 4 * left),
      spike(base, angle + Math.PI, length * left * 0.6, 4 * left)
    ]
  })
  paint(graphics, shards, [
    [EDGE, 2],
    [PALE, 0],
    [WHITE, -2]
  ])

  // White star, full at once, then opened by the shards leaving it.
  const star = Quadratic.Out(clamp01((age + 20) / 50))
  const fade = 1 - clamp01((age - 60) / 80)
  // Gone before it shrinks to its rim.
  if (fade > 0.4)
    paint(
      graphics,
      [
        ball(center, 15 * size * star * fade),
        ...burst.spikes.map(({ angle, reach }) =>
          spike(center, angle, reach * size * star * fade, 7 * size * fade)
        )
      ],
      ENERGY
    )

  for (const { angle, reach, start } of burst.sparks) {
    const life = (age - start) / (BURST_DURATION - start)
    if (life <= 0 || life >= 1) continue
    const { x, y } = at(angle, reach * size * (0.8 + life * 0.35))
    const arm = 7 * Math.sin(Math.PI * clamp01(life + 0.2))
    paint(
      graphics,
      [0, 1, 2, 3].map((side) =>
        spike({ x, y }, (side * Math.PI) / 2, arm, 2.5)
      ),
      [
        [EDGE, 2],
        [WHITE, 0]
      ]
    )
  }
}

export const chargeBeamAnimation: AbilityAnimation = (args) => {
  const { scene, pokemonsOnBoard, positionX, positionY, flip, delay } = args
  const { targetX, targetY, data } = args
  const cells = getCastCells(args)
  // Enemies in the order of the jumps; a bounced cast only has its aim.
  const victims = Array.isArray(data?.targets)
    ? getImpactCells(data).slice(0, MAX_VICTIMS)
    : cells?.hasTarget
      ? [{ x: targetX, y: targetY }]
      : []
  if (!cells || victims.length === 0) return

  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const xurkitree =
    caster?.sprite?.texture.key === PkmIndex[Pkm.XURKITREE] ? caster : undefined
  const [discharge] = xurkitree
    ? getSpriteFrameTimes(xurkitree, Ability.CHARGE_BEAM, SHOCK_DURATION, [
        SHOCK_DISCHARGE
      ])
    : [DEFAULT_RELEASE]
  const release = discharge - FRAME_DELAY
  let released = Infinity

  const noise = createNoise()
  const hits = victims.map(({ x, y }, index) => {
    const pokemon = findPokemonAt(pokemonsOnBoard, x, y)
    const [cellX, cellY] = transformEntityCoordinates(x, y, flip)
    return {
      pokemon,
      getBody: trackBody(pokemon, { x: cellX, y: cellY }),
      contact: TRAVEL + index * JUMP,
      cut: CUT + index * CUT_STAGGER,
      half: BEAM_HALF[index],
      radius: BALL_RADIUS[index],
      burst: createBurst(),
      tint: addPokemonTintOverlay(scene, pokemon, PALE)
    }
  })

  // The charge gathers in front of the head, on the side of the first enemy.
  const getCaster = trackBody(caster, {
    x: cells.caster[0],
    y: cells.caster[1]
  })
  const body = getCaster()
  // Kept from the cast: the discharge makes the sprite's frames taller.
  const rise = body.y - Phaser.Math.Linear(body.top, body.center, 0.45)
  const first = hits[0].getBody()
  const aim = Math.atan2(first.center - body.y + rise, first.x - body.x)
  const ahead = {
    x: Math.cos(aim) * 36,
    y: Math.sin(aim) * (Math.sin(aim) < 0 ? 18 : 32)
  }
  const gathering = Array.from({ length: 13 }, (_, index) => ({
    start: (index / 13) * 0.98 - 0.08,
    angle: index * 2.4 + random(-0.4, 0.4),
    reach: random(26, 40)
  }))

  const lastHit = hits[hits.length - 1]
  const [graphics] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: release + MAX_LATE + lastHit.cut + DRAIN / 2 + BURST_DURATION,
    delay,
    companions: hits.map(({ tint }) => tint),
    onUpdate: draw
  })

  function draw(elapsed: number) {
    const { x, y } = getCaster()
    const source = { x: x + ahead.x, y: y - rise + ahead.y }
    if (
      released === Infinity &&
      elapsed >= release &&
      (!xurkitree || isDischarging(xurkitree) || elapsed >= release + MAX_LATE)
    )
      released = elapsed
    const age = elapsed - released
    const strike = Math.floor(elapsed / RESHAPE)

    if (age < 0) {
      const progress = elapsed / release
      drawLightning(
        graphics,
        gathering.flatMap(({ start, angle, reach }, index) => {
          const life = (progress - start) / 0.3
          if (life <= 0 || life >= 1) return []
          // Falls onto the ball: its inner end leads, its outer end follows.
          const near = 6 + reach * (1 - life) ** 2 * 0.6
          const far = near + 26 * (1 - life * 0.4)
          return [
            getZigzag(
              {
                x: source.x + Math.cos(angle) * far,
                y: source.y + Math.sin(angle) * far
              },
              {
                x: source.x + Math.cos(angle + 0.6) * near,
                y: source.y + Math.sin(angle + 0.6) * near
              },
              6,
              7,
              noise,
              strike * 13 + index * 23
            )
          ]
        })
      )
      const radius =
        3 + 10 * Quadratic.In(clamp01(progress)) + noise(strike) * 1.5
      paint(graphics, [ball(source, radius)], ENERGY)
      return
    }

    const centers = hits.map(({ getBody }) => {
      const { x, center } = getBody()
      return { x, y: center }
    })
    const links = hits.map((hit, index) => {
      const from = index === 0 ? source : centers[index - 1]
      const to = centers[index]
      const leaves = index === 0 ? 0 : hits[index - 1].contact
      return {
        from,
        to,
        head: clamp01((age - leaves + FRAME_DELAY) / (hit.contact - leaves)),
        tail: Quadratic.In(clamp01((age - hit.cut) / DRAIN)),
        half: hit.half,
        radius: hit.half + 9,
        seed: strike * 37 + index * 53
      }
    })
    const windings = links.flatMap(({ from, to, head, tail, radius, seed }) =>
      head > 0 && tail === 0
        ? WINDINGS.slice(
            0,
            Math.hypot(to.x - from.x, to.y - from.y) * head < LONG_BEAM ? 2 : 3
          ).flatMap((place, index) =>
            getWinding(from, to, head, radius, place, noise, seed + index * 41)
          )
        : []
    )
    const linesOf = (front: boolean) =>
      windings
        .filter((part) => part.front === front)
        .map(({ points }) => points)
    drawLightning(graphics, linesOf(false))

    // Balls and beams share their layers, so that the chain reads as one body.
    const crackles: Point[][] = []
    const shapes: Shape[] = []
    const addBall = (center: Point, radius: number, seed: number) => {
      const size = radius + noise(seed) * 1.5
      if (size < 2) return
      shapes.push(ball(center, size))
      if (size < 6) return
      for (let index = 0; index < 3; index++) {
        const angle = seed * 1.3 + (index / 3) * Math.PI * 2 + noise(seed) * 0.6
        const reach = size + 20 + noise(seed + index * 11) * 7
        crackles.push(
          getZigzag(
            {
              x: center.x + Math.cos(angle) * size,
              y: center.y + Math.sin(angle) * size
            },
            {
              x: center.x + Math.cos(angle + 0.25) * reach,
              y: center.y + Math.sin(angle + 0.25) * reach
            },
            5,
            5,
            noise,
            seed + index * 19
          )
        )
      }
    }

    const flash = 1 - clamp01((age - 17) / 90)
    addBall(
      source,
      (11 + 13 * flash) * (1 - clamp01((age - CUT) / DRAIN)),
      strike
    )
    for (const { from, to, head, tail, half, seed } of links)
      if (head > 0 && tail < 1)
        shapes.push(beam(from, to, tail, head, half, noise, seed))
    hits.forEach((hit, index) => {
      const since = age - hit.contact
      if (since < 0 || age >= hit.cut + DRAIN / 2) return
      const center = centers[index]
      const seed = strike + 40 * (index + 1)
      const swell = 1 + 0.5 * getFlashLevel(since + FRAME_DELAY, 17, 90)
      addBall(center, hit.radius * swell, seed)
      for (let ray = 0; ray < 5; ray++)
        shapes.push(
          spike(
            center,
            seed * 0.9 + ((ray + noise(seed + ray) * 0.35) / 5) * Math.PI * 2,
            hit.radius * swell * (2 + noise(seed + ray * 7) * 0.7),
            hit.radius * 0.45
          )
        )
    })
    drawLightning(graphics, crackles)
    paint(graphics, shapes, ENERGY)
    drawLightning(graphics, linesOf(true))

    hits.forEach((hit, index) => {
      syncPokemonTintOverlay(
        hit.tint,
        hit.pokemon?.sprite,
        0.6 * getFlashLevel(age - hit.contact, 40, 280, 90)
      )
      drawBurst(
        graphics,
        centers[index],
        hit.burst,
        hit.radius / BALL_RADIUS[0],
        age - hit.cut - DRAIN / 2,
        noise,
        index * 71
      )
    })
  }
}
