import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getBoardBounds,
  getFlashLevel,
  getImpactCells,
  getPokemonAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"
import { fillPixelPolygon, getFlameOutline, snap } from "./torn-flames"

// Timeline in ms from the cast; damage is applied at the cast.
const DURATION = 1000
const AURA_GROWTH = 150
const RELEASE = 170
const AURA_END = 430
const AURA_RADIUS = 90

const AREA_RADIUS = 4
const WAVE_MS_PER_CELL = 50
// The wave dies out at the edge of the outermost cells.
const WAVE_REACH = AREA_RADIUS + 0.5
const WAVE_FLAMES = 45
// Distances in cells at which more flames join, as the wave grows longer.
const WAVE_JOINS = [0.7, 1.4, 2.2]

// From the contact on each victim.
const RING_OPEN = 80
const RING_BREAK = 230
const RING_END = 470
const RING_RADIUS = 48
const RING_PIECES = 6
const COLUMN_FLAMES = 15
const COLUMN_FIRST_FLAMES = 7
const COLUMN_CORES = 6
const COLUMN_EMISSION = 220
const COLUMN_FLAME_LIFETIME = 270
const COLUMN_HALF_WIDTH = 27
const COLUMN_HEIGHT = 112
const COLUMN_RISE = 40
// The column clears the body of tall Pokemon, without covering the next cell.
const COLUMN_CLEARANCE = 38
const COLUMN_MAX_SCALE = 1.25
const STRAND_HEIGHT = 108
const STRAND_POINTS = 34
const STRAND_END = 420
const TINT_PEAK = 60
const TINT_END = 280

const DARK_CRIMSON = 0x6e0020
const CRIMSON = 0xc4062f
const BRIGHT_CRIMSON = 0xf02850
const MAGENTA = 0xc01596
const BRIGHT_MAGENTA = 0xf03cb4
const PINK = 0xff9ad8
const INDIGO = 0x34107a
const VIOLET = 0x6a18c0
const BRIGHT_VIOLET = 0xa838ff
const PALE_VIOLET = 0xf0b8ff
const HIT_TINT = 0x8a0030

type FlameLayer = { color: number; size: number; cools: number }

const CRIMSON_FLAME: FlameLayer[] = [
  { color: DARK_CRIMSON, size: 1, cools: 0 },
  { color: CRIMSON, size: 0.84, cools: 0.1 },
  { color: BRIGHT_MAGENTA, size: 0.56, cools: 0.9 },
  { color: PINK, size: 0.3, cools: 1 }
]
const MAGENTA_FLAME: FlameLayer[] = [
  { color: MAGENTA, size: 1, cools: 0 },
  { color: BRIGHT_MAGENTA, size: 0.6, cools: 0.8 }
]
const DARK_FLAME: FlameLayer[] = [{ color: DARK_CRIMSON, size: 1, cools: 0 }]
const VIOLET_FLAME: FlameLayer[] = [
  { color: INDIGO, size: 1, cools: 0 },
  { color: VIOLET, size: 0.82, cools: 0 },
  { color: BRIGHT_VIOLET, size: 0.45, cools: 0.8 }
]

/** The column keeps its hot colors up to its tips. */
const COLUMN_FLAME: FlameLayer[] = [
  { color: DARK_CRIMSON, size: 1, cools: 0 },
  { color: CRIMSON, size: 0.88, cools: 0.1 },
  { color: BRIGHT_MAGENTA, size: 0.7, cools: 0.9 },
  { color: PINK, size: 0.4, cools: 1 }
]

/**
 * Rows of swirling flames of the aura, in drawing order: crimson outside,
 * violet near the body, marbled where they overlap. `spread` is the variation
 * of their radius.
 */
const AURA_ROWS = [
  { layers: CRIMSON_FLAME, heat: 0.15, radius: 0.8, spread: 0.1, count: 11 },
  { layers: MAGENTA_FLAME, heat: 0.7, radius: 0.6, spread: 0.2, count: 8 },
  { layers: DARK_FLAME, heat: 0, radius: 0.7, spread: 0.2, count: 6 },
  { layers: VIOLET_FLAME, heat: 0.8, radius: 0.46, spread: 0.3, count: 8 },
  { layers: MAGENTA_FLAME, heat: 1, radius: 0.5, spread: 0.35, count: 4 }
]

const FLICKER_MS = 80
const FLAME_SWAY = 0.22

const random = Phaser.Math.FloatBetween
const { Cubic, Quadratic } = Phaser.Math.Easing
const { Linear } = Phaser.Math

type Point = { x: number; y: number }
type Flame = { length: number; width: number; heat: number; shape: number }

/**
 * Torn flames drawn layer by layer, so that they merge into one body. `place`
 * maps a point of a flame, in px along and across it, to the scene.
 */
function drawFlames<F extends Flame>(
  graphics: GameObjects.Graphics,
  flames: F[],
  layers: FlameLayer[],
  place: (flame: F, along: number, across: number) => Point
) {
  const outlines = flames.map((flame) => getFlameOutline(flame.shape))
  for (const layer of layers) {
    for (const [index, flame] of flames.entries()) {
      const size = layer.size * (1 - layer.cools * (1 - flame.heat))
      if (size * flame.width < 3 || size * flame.length < 4) continue
      fillPixelPolygon(
        graphics,
        outlines[index].map(([along, across]) => {
          const height = along * size
          const sway =
            Math.sin(flame.shape * 1.7 - height * 2.4) * height * FLAME_SWAY
          return place(
            flame,
            height * flame.length,
            (across * size + sway) * flame.width
          )
        }),
        layer.color
      )
    }
  }
}

/**
 * Places a flame curled around `center`: it leads a clockwise spin with its
 * base and trails its tip, pulled outward (or inward) by `lean`.
 */
function curl(center: Point, lean: number, ratio = 1) {
  return (
    flame: { radius: number; angle: number },
    along: number,
    across: number
  ) => {
    const direction = flame.angle - along / Math.max(flame.radius, 20)
    const distance = flame.radius + lean * along + across
    return {
      x: center.x + Math.cos(direction) * distance,
      y: center.y + Math.sin(direction) * distance * ratio
    }
  }
}

/** Uneven closed ring; `hole` is its inner radius, 0 for a disc. */
function getRingOutline(
  center: Point,
  radius: number,
  hole: number,
  turn: number,
  ratio = 1
): Point[] {
  const steps = 28
  const contour = (size: number, phase: number) =>
    Array.from({ length: steps + 1 }, (_, index) => {
      const angle = (index / steps) * Math.PI * 2
      const distance =
        size *
        (1 +
          0.08 * Math.sin(angle * 5 - turn * 5 + phase) +
          0.06 * Math.sin(angle * 8 - turn * 8 - phase))
      return {
        x: center.x + Math.cos(angle) * distance,
        y: center.y + Math.sin(angle) * distance * ratio
      }
    })
  // The two contours are joined by a seam that the even-odd fill cancels.
  return hole < 3
    ? contour(radius, 0)
    : [...contour(radius, 0), ...contour(hole, 2).reverse()]
}

export const fieryWrathAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  flip,
  delay = 0,
  data
}) => {
  if (!isBoardCell(positionX, positionY)) return

  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  // The wave starts from the caster's place at the cast, even if it moves.
  const origin = getPokemonAnchors(casterSprite, { x: cellX, y: cellY })
  const bounds = getBoardBounds(flip)

  // 1) Aura: rows of flames swirling behind the caster, faster near the body.
  const aura = AURA_ROWS.map((row) => ({
    layers: row.layers,
    flames: Array.from({ length: row.count }, (_, index) => ({
      heat: row.heat,
      radius: row.radius * AURA_RADIUS * random(1 - row.spread, 1 + row.spread),
      angle: ((index + random(-0.35, 0.35)) / row.count) * Math.PI * 2,
      spin: 1.7 - row.radius * 0.8 + random(-0.15, 0.15),
      length: random(62, 96) * (0.4 + 0.75 * row.radius),
      width: random(22, 38) * (0.4 + 0.75 * row.radius),
      leaves: random(0, 0.35),
      shape: random(0, 4)
    }))
  }))

  // 2) Wave: broken flames spinning outward over the area, at the same speed in
  // every direction so that they reach each unit at its contact.
  const getReach = (angle: number) => {
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    return Math.min(
      WAVE_REACH * CELL_WIDTH,
      ((x > 0 ? bounds.right : bounds.left) - origin.x) / x,
      ((y > 0 ? bounds.bottom : bounds.top) - origin.y) / y
    )
  }
  const lobe = random(0, Math.PI * 2)
  const wave = Array.from({ length: WAVE_FLAMES }, (_, index) => {
    const leads = index % 3 !== 2
    const turn =
      ((index + random(-0.4, 0.4)) / WAVE_FLAMES) * Math.PI * 2 + 0.01
    return {
      leads,
      turn,
      from: WAVE_JOINS[index % 3] * CELL_WIDTH,
      lag:
        CELL_WIDTH *
        (leads
          ? 0.1 * (1 + Math.sin(turn * 3 + lobe)) + random(0, 0.16)
          : random(0.45, 0.8)),
      length: leads ? random(84, 132) : random(56, 84),
      width: leads ? random(18, 24) : random(14, 18),
      shape: random(0, 4)
    }
  })

  // 3) Contact on each enemy hit, smaller on a crowd.
  const cells = getImpactCells(data)
  const contactScale = Phaser.Math.Clamp(1 - (cells.length - 3) * 0.075, 0.7, 1)
  const victims = cells
    .map((cell) => {
      const [x, y] = transformEntityCoordinates(cell.x, cell.y, flip)
      const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
      const distance = Math.hypot(cell.x - positionX, cell.y - positionY)
      const body = getPokemonAnchors(sprite, { x, y })
      return {
        sprite,
        fallback: { x, y },
        contact: distance * WAVE_MS_PER_CELL,
        columnScale: Phaser.Math.Clamp(
          (body.y - body.top + COLUMN_CLEARANCE) / COLUMN_HEIGHT,
          contactScale,
          COLUMN_MAX_SCALE
        ),
        tint: addPokemonTintOverlay(scene, sprite, HIT_TINT),
        turn: random(0, Math.PI * 2),
        pieces: Array.from({ length: RING_PIECES }, (_, index) => ({
          angle: ((index + random(-0.2, 0.2)) / RING_PIECES) * Math.PI * 2,
          width: random(20, 28),
          shape: random(0, 4)
        })),
        flames: Array.from({ length: COLUMN_FLAMES }, (_, index) => {
          const first = index < COLUMN_FIRST_FLAMES
          // Steps of 4 spread consecutive flames over the whole width.
          const slot = first
            ? index / (COLUMN_FIRST_FLAMES - 1)
            : (((index - COLUMN_FIRST_FLAMES) * 4) % 7) / 6
          const across = slot * 2 - 1
          const middle = 1 - Math.abs(across)
          return {
            across: across + random(-0.12, 0.12),
            start: first
              ? random(-25, 5)
              : 40 +
                ((index - COLUMN_FIRST_FLAMES) /
                  (COLUMN_FLAMES - COLUMN_FIRST_FLAMES)) *
                  COLUMN_EMISSION,
            length: COLUMN_HEIGHT * (0.74 + 0.26 * middle) * random(0.86, 1.08),
            width: random(25, 33),
            heat: 0.5 + 0.5 * middle,
            shape: random(0, 4)
          }
        }),
        // Magenta tongues inside the column, tall enough to clear the body.
        cores: Array.from({ length: COLUMN_CORES }, (_, index) => ({
          across: (index % 2 === 0 ? -1 : 1) * random(0.05, 0.5),
          start: Math.max(0, index - 1) * 46 + random(-10, 10),
          length: COLUMN_HEIGHT * random(0.72, 0.9),
          width: random(17, 23),
          heat: 1,
          shape: random(0, 4)
        })),
        frontFlames: [-1, -0.45, 0.1, 0.55, 1].map((side) => ({
          x: side * 30 + random(-3, 3),
          y: 14 - 7 * side * side,
          start: random(0, 20),
          length: random(30, 44),
          width: random(20, 28),
          heat: random(0.1, 0.5),
          shape: random(0, 4)
        }))
      }
    })
    .sort((a, b) => a.fallback.y - b.fallback.y)

  const companions = victims.flatMap(({ tint }) => (tint ? [tint] : []))

  // Advances every flame's shape.
  let flicker = 0

  const drawAura = (elapsed: number) => {
    if (elapsed >= AURA_END) return
    const caster = getPokemonAnchors(casterSprite, { x: cellX, y: cellY })
    const center = { x: caster.x, y: caster.center + 6 }
    const release = clamp01((elapsed - RELEASE) / (AURA_END - RELEASE))
    const grown = 0.3 + 0.7 * Cubic.Out(clamp01(elapsed / AURA_GROWTH))
    const spin = elapsed * 0.011 + release * 1.8

    // Backdrops that open from their center.
    const hole = Quadratic.Out(clamp01(release * 1.7))
    if (hole < 1) {
      for (const [color, size] of [
        [DARK_CRIMSON, 0.84],
        [INDIGO, 0.56]
      ]) {
        const radius = AURA_RADIUS * size * grown * (1 + 0.25 * release)
        fillPixelPolygon(
          below,
          getRingOutline(center, radius, radius * hole, spin * 0.6),
          color
        )
      }
    }

    for (const row of aura) {
      drawFlames(
        below,
        row.flames.map((flame) => {
          const leaving = clamp01((release - flame.leaves) / 0.65)
          return {
            radius: flame.radius * grown * (1 + 0.75 * Quadratic.In(release)),
            angle: flame.angle + spin * flame.spin,
            length: flame.length * grown * (1 - 0.5 * leaving),
            width: flame.width * grown * (1 - leaving),
            heat: flame.heat,
            shape: flame.shape + flicker
          }
        }),
        row.layers,
        curl(center, 0.38)
      )
    }
  }

  const drawWave = (age: number) => {
    if (age < 0) return
    const front = (age / WAVE_MS_PER_CELL) * CELL_WIDTH
    const flames = wave.flatMap((flame) => {
      const radius = front - flame.lag
      if (radius < flame.from) return []
      const angle = flame.turn + 0.75 * Math.log(0.5 + radius / CELL_WIDTH)
      const reach = getReach(angle)
      if (radius > reach) return []
      // Sharpens as it joins and thins out at the edge of the area.
      const size =
        clamp01((radius - flame.from) / (0.5 * CELL_WIDTH) + 0.3) *
        clamp01((reach - radius) / 40)
      return {
        leads: flame.leads,
        radius,
        angle,
        length: flame.length * (0.5 + 0.5 * size),
        width: flame.width * size,
        heat: 0.75,
        shape: flame.shape + flicker
      }
    })
    const place = curl(origin, -0.3)
    drawFlames(
      ground,
      flames.filter((flame) => !flame.leads),
      VIOLET_FLAME,
      place
    )
    drawFlames(
      ground,
      flames.filter((flame) => flame.leads),
      CRIMSON_FLAME,
      place
    )
  }

  /** Two violet strands turning up around the column, behind then in front. */
  const drawStrands = (
    age: number,
    base: Point,
    { turn, columnScale }: (typeof victims)[number]
  ) => {
    const head = Quadratic.Out(clamp01(age / 150))
    const tail = Quadratic.InOut(clamp01((age - 120) / (STRAND_END - 120)))
    if (head - tail < 0.05) return
    for (const [color, thickness] of [
      [BRIGHT_VIOLET, 6],
      [PALE_VIOLET, 2]
    ]) {
      for (let index = 0; index <= STRAND_POINTS * 2 + 1; index++) {
        const along = Math.floor(index / 2) / STRAND_POINTS
        const height = Linear(tail, head, along)
        const angle = turn + age * 0.009 + height * 2.8 + (index % 2) * Math.PI
        const radius = Linear(46, 30, height) * contactScale
        const size = Math.max(
          2,
          snap(thickness * Math.sin(Math.PI * clamp01(along * 0.9 + 0.05)))
        )
        const x = base.x + Math.cos(angle) * radius
        const y =
          base.y +
          Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO -
          height * STRAND_HEIGHT * columnScale
        const layer = Math.sin(angle) > 0 ? above : below
        layer.fillStyle(color, 1)
        layer.fillRect(snap(x - size / 2), snap(y - size / 2), size, size)
      }
    }
  }

  const drawContact = (age: number, victim: (typeof victims)[number]) => {
    syncPokemonTintOverlay(
      victim.tint,
      victim.sprite?.sprite,
      0.7 * getFlashLevel(age, TINT_PEAK, TINT_END, 110)
    )
    if (age < 0) return
    const target = getPokemonAnchors(victim.sprite, victim.fallback)
    const base = { x: target.x, y: target.y + 4 }

    if (age < RING_END) {
      const open = Cubic.Out(clamp01(0.2 + age / RING_OPEN))
      const breaking = clamp01((age - RING_BREAK) / (RING_END - RING_BREAK))
      const radius = RING_RADIUS * contactScale * open * (1 + 0.15 * breaking)
      const turn = victim.turn + age * 0.006
      // The disc opens from its center into the ring.
      const hole = clamp01((age - 110) / 200)
      if (hole < 1) {
        fillPixelPolygon(
          below,
          getRingOutline(
            base,
            radius * 0.8,
            radius * 0.8 * hole,
            turn,
            GROUND_EFFECT_HEIGHT_RATIO
          ),
          MAGENTA
        )
      }
      drawFlames(
        below,
        victim.pieces.map((piece) => ({
          radius,
          angle: piece.angle + turn,
          length: radius * 1.7 * (1 - 0.8 * breaking),
          width: piece.width * contactScale * open * (1 - breaking),
          heat: 0.2,
          shape: piece.shape + flicker
        })),
        CRIMSON_FLAME.slice(1),
        curl(base, 0.12, GROUND_EFFECT_HEIGHT_RATIO)
      )
    }

    drawStrands(age, base, victim)

    const rise = (
      flame: { base: Point; lean: number },
      along: number,
      across: number
    ) => ({
      x: flame.base.x + across + flame.lean * along,
      y: flame.base.y - along
    })
    for (const [flames, layers] of [
      [victim.flames, COLUMN_FLAME],
      [victim.cores, MAGENTA_FLAME]
    ] as const) {
      const rising = flames.flatMap((flame) => {
        const progress = (age - flame.start) / COLUMN_FLAME_LIFETIME
        if (progress <= 0 || progress >= 1) return []
        const grow = Cubic.Out(clamp01(0.25 + progress / 0.25))
        const tear = Quadratic.In(clamp01((progress - 0.3) / 0.7))
        return {
          base: {
            x: base.x + flame.across * COLUMN_HALF_WIDTH * contactScale,
            y: base.y + 6 - COLUMN_RISE * contactScale * tear
          },
          lean: -flame.across * 0.1,
          length: flame.length * victim.columnScale * grow * (1 - 0.55 * tear),
          width: flame.width * contactScale * grow * (1 - 0.6 * tear),
          heat: flame.heat * (1 - 0.8 * tear),
          shape: flame.shape + flicker
        }
      })
      drawFlames(below, rising, layers, rise)
    }
    drawFlames(
      above,
      victim.frontFlames.flatMap((flame) => {
        const size =
          contactScale *
          clamp01(0.3 + (age - flame.start) / 50) *
          (1 - clamp01((age - 200 - flame.start) / 120))
        if (size === 0) return []
        return {
          base: {
            x: base.x + flame.x * contactScale,
            y: base.y + flame.y * contactScale
          },
          lean: 0,
          length: flame.length * size,
          width: flame.width * size,
          heat: flame.heat,
          shape: flame.shape + flicker
        }
      }),
      CRIMSON_FLAME,
      rise
    )
  }

  const [ground, below, above] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.HIT_FX_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    companions,
    onUpdate: (elapsed) => {
      const age = elapsed - RELEASE
      flicker = elapsed / FLICKER_MS
      drawWave(age)
      drawAura(elapsed)
      for (const victim of victims) drawContact(age - victim.contact, victim)
    }
  })
}
