import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getBoardBounds,
  getFlashLevel,
  getImpactCells,
  getPokemonAnchors,
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage is applied at the cast. The eruption
// follows Moltres's wings snapping open, and shifts every later phase.
const DURATION = 1000
const ERUPTION = 190
const MAX_ERUPTION = 260
const POSE_DURATION = 27 * DURATION_UNIT_MS
const WINGS_OPEN = 11 * DURATION_UNIT_MS
// The cast tween starts one 60 Hz frame after the sprite.
const FRAME_DELAY = 1000 / 60

const AREA_RADIUS = 4
const FRONT_MS_PER_CELL = 50
// The front dies out at the edge of the outermost cells.
const FRONT_REACH = AREA_RADIUS + 0.5
// Two leading flames for each follower.
const FRONT_FLAMES = 54
// Distances in cells at which more flames join, as the front grows longer.
const FRONT_JOINS = [0.3, 1.5]
const WAKE_SHREDS = 54
const WAKE_LIFETIME = 280

const FEET_FLAMES = 9
const FEET_FADE = 60
const CROWN_BACK = 11
const CROWN_FRONT = 6
const CROWN_LIFETIME = 300
const CROWN_REACH = 92

// From the contact on each victim.
const V_LIFETIME = 420
const V_LENGTH = 84
// Flames of one side, from the steepest to the flattest, in rad from vertical.
const V_LEANS = [0.35, 0.72, 1.15]
const V_LENGTHS = [0.85, 1, 0.7]
const BLAST = { start: 50, full: 100, open: 150, end: 270 }
const BLAST_SPIKES = 9
const BLAST_RADIUS = 38
// Keeps a lone small target visible; a crowd's blasts are already smaller.
const BLAST_MAX_SCALE = 0.8
const SHREDS = 6
const SHRED_LIFETIME = 420
const TINT_PEAK = 60
const TINT_END = 280

const RED = 0xd63900
const ORANGE = 0xff8216
const YELLOW = 0xffe21a
const CREAM = 0xfffbd8
const CASTER_GLOW = 0xffb43c
const BURN_TINT = 0xff5a1e

/** Layers of a torn flame: its hottest colors stay near the base. */
const FLAME_LAYERS = [
  { color: RED, size: 1, cools: 0 },
  { color: ORANGE, size: 0.8, cools: 0.25 },
  { color: YELLOW, size: 0.6, cools: 0.8 },
  { color: CREAM, size: 0.36, cools: 1 }
]

// Time a flame takes to morph from one outline to the next.
const FLICKER_MS = 80
const FLAME_SWAY = 0.28

/**
 * Torn outlines of a flame, as (along, across) from its base to its tip. Flames
 * morph from one to the next, so all have the same number of points.
 */
const FLAME_OUTLINES: [number, number][][] = [
  [
    [0, 0.3],
    [0.2, 0.5],
    [0.42, 0.36],
    [0.58, 0.5],
    [0.72, 0.2],
    [1, 0.12],
    [0.8, -0.12],
    [0.66, -0.44],
    [0.48, -0.26],
    [0.3, -0.5],
    [0.08, -0.34]
  ],
  [
    [0, 0.34],
    [0.26, 0.46],
    [0.5, 0.48],
    [0.62, 0.2],
    [0.84, 0.26],
    [1, -0.08],
    [0.7, -0.16],
    [0.52, -0.5],
    [0.36, -0.3],
    [0.2, -0.48],
    [0, -0.28]
  ],
  [
    [0, 0.32],
    [0.18, 0.42],
    [0.34, 0.54],
    [0.54, 0.34],
    [0.7, 0.42],
    [0.96, 0.24],
    [0.74, 0.02],
    [0.9, -0.3],
    [0.56, -0.36],
    [0.34, -0.42],
    [0.1, -0.36]
  ],
  [
    [0, 0.3],
    [0.22, 0.36],
    [0.4, 0.5],
    [0.6, 0.3],
    [0.78, 0.06],
    [1, -0.2],
    [0.82, -0.34],
    [0.6, -0.3],
    [0.44, -0.54],
    [0.24, -0.34],
    [0.06, -0.4]
  ]
]

const random = Phaser.Math.FloatBetween
const { Cubic, Quadratic } = Phaser.Math.Easing
const snap = (value: number) => Math.round(value / 2) * 2

type Point = { x: number; y: number }

/** Fills a polygon in 2 px rows, to match the pixel size of the sprites. */
function fillPixelPolygon(
  graphics: GameObjects.Graphics,
  points: Point[],
  color: number
) {
  const rows = points.map((point) => point.y)
  const bottom = Math.max(...rows)
  graphics.fillStyle(color, 1)
  for (let row = snap(Math.min(...rows)); row < bottom; row += 2) {
    const middle = row + 1
    const crossings: number[] = []
    points.forEach((from, index) => {
      const to = points[(index + 1) % points.length]
      if (from.y <= middle === to.y <= middle) return
      const t = (middle - from.y) / (to.y - from.y)
      crossings.push(from.x + (to.x - from.x) * t)
    })
    crossings.sort((a, b) => a - b)
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const left = snap(crossings[index])
      const width = snap(crossings[index + 1]) - left
      if (width > 0) graphics.fillRect(left, row, width, 2)
    }
  }
}

/** Outline at `shape`, whose fraction morphs toward the next outline. */
function getFlameOutline(shape: number) {
  const index = Math.floor(shape)
  const from = FLAME_OUTLINES[index % FLAME_OUTLINES.length]
  const to = FLAME_OUTLINES[(index + 1) % FLAME_OUTLINES.length]
  return from.map(([along, across], point) => [
    Phaser.Math.Linear(along, to[point][0], shape - index),
    Phaser.Math.Linear(across, to[point][1], shape - index)
  ])
}

/**
 * Torn flame standing on `base` along `heading`; `heat` 1 is white-hot, 0 red.
 * It licks and sways as `shape` increases.
 */
function drawTornFlame(
  graphics: GameObjects.Graphics,
  base: Point,
  heading: Point,
  length: number,
  width: number,
  heat: number,
  shape: number
) {
  const norm = Math.hypot(heading.x, heading.y)
  if (norm === 0 || length < 4 || width < 3) return
  const dx = heading.x / norm
  const dy = heading.y / norm
  const outline = getFlameOutline(shape)
  for (const layer of FLAME_LAYERS) {
    const size = layer.size * (1 - layer.cools * (1 - heat))
    if (size * width < 2) continue
    fillPixelPolygon(
      graphics,
      outline.map(([along, across]) => {
        const height = along * size
        const sway = Math.sin(shape * 1.7 - height * 2.4) * height * FLAME_SWAY
        const forward = height * length
        const sideways = (across * size + sway) * width
        return {
          x: base.x + dx * forward - dy * sideways,
          y: base.y + dy * forward + dx * sideways
        }
      }),
      layer.color
    )
  }
}

/** Flame that bursts from `base`, then tears off along its heading and cools. */
function drawBurstFlame(
  graphics: GameObjects.Graphics,
  base: Point,
  heading: Point,
  length: number,
  width: number,
  age: number,
  shape: number
) {
  if (age < 0 || age >= 1) return
  const grow = Cubic.Out(clamp01(0.25 + age / 0.25))
  const tear = Quadratic.In(clamp01((age - 0.3) / 0.7))
  const norm = Math.hypot(heading.x, heading.y)
  const shift = (length * 0.85 * tear) / norm
  drawTornFlame(
    graphics,
    { x: base.x + heading.x * shift, y: base.y + heading.y * shift },
    heading,
    length * grow * (1 - 0.8 * tear),
    width * grow * (1 - 0.55 * tear),
    1 - clamp01((age - 0.3) / 0.5),
    shape
  )
}

export const overheatAnimation: AbilityAnimation = ({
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
  const eruption =
    casterSprite?.pokemon.index === PkmIndex[Pkm.MOLTRES]
      ? Math.min(
          MAX_ERUPTION,
          getSpriteFrameTimes(casterSprite, Ability.OVERHEAT, POSE_DURATION, [
            WINGS_OPEN
          ])[0] - FRAME_DELAY
        )
      : ERUPTION
  // The front starts from the caster's place at the cast, even if it moves.
  const origin = getPokemonAnchors(casterSprite, { x: cellX, y: cellY })
  const bounds = getBoardBounds(flip)

  // 1) Gathering: low flames around the feet.
  const feet = Array.from({ length: FEET_FLAMES }, (_, index) => {
    const angle = (index / FEET_FLAMES) * Math.PI * 2 + random(-0.2, 0.2)
    const front = Math.sin(angle) > 0
    return {
      front,
      angle,
      start: random(-0.15, 0.2),
      length: random(34, 50) * (front ? 0.7 : 1),
      width: random(18, 24),
      shape: random(0, 4)
    }
  })

  // 2) Eruption: a crown of flames opening like petals.
  const crown = Array.from({ length: CROWN_BACK + CROWN_FRONT }, (_, index) => {
    const front = index >= CROWN_BACK
    // Front petals leave the middle clear so the body stays readable.
    const angle = front
      ? (index % 2 === 0 ? 0 : Math.PI / 2) + random(0.2, 1.2)
      : Math.PI *
        (0.97 + (1.06 * (index + random(-0.3, 0.3))) / (CROWN_BACK - 1))
    return {
      front,
      angle,
      heading: {
        x: Math.cos(angle),
        y: Math.sin(angle) * GROUND_EFFECT_HEIGHT_RATIO - (front ? 0.45 : 0.75)
      },
      length: CROWN_REACH * random(0.8, 1.1) * (front ? 0.62 : 1),
      width: random(26, 34) * (front ? 0.75 : 1),
      start: random(0, 40),
      shape: random(0, 4)
    }
  })

  // 3) Fire front: a broken wall of flames spreading at the same speed in every
  // direction, so it reaches each unit at its contact.
  const getReach = (direction: Point) =>
    Math.min(
      FRONT_REACH * CELL_WIDTH,
      ((direction.x > 0 ? bounds.right : bounds.left) - origin.x) / direction.x,
      ((direction.y > 0 ? bounds.bottom : bounds.top) - origin.y) / direction.y
    )
  // Tall flames lead in uneven packets, shorter and cooler ones fill the gaps
  // behind them.
  const [packetA, packetB, lobe] = [0, 0, 0].map(() => random(0, Math.PI * 2))
  const front = Array.from({ length: FRONT_FLAMES }, (_, index) => {
    const leads = index % 3 !== 2
    const turn =
      ((index + random(-0.4, 0.4)) / FRONT_FLAMES) * Math.PI * 2 + 0.01
    const angle =
      turn +
      0.03 * Math.sin(turn * 7 + packetA) +
      0.02 * Math.sin(turn * 11 + packetB)
    // Flames that packets pull apart are wider.
    const spread =
      1 +
      0.21 * Math.cos(turn * 7 + packetA) +
      0.22 * Math.cos(turn * 11 + packetB)
    const direction = { x: Math.cos(angle), y: Math.sin(angle) }
    const length = leads ? random(44, 66) : random(26, 38)
    return {
      direction,
      reach: getReach(direction),
      from: FRONT_JOINS[index % 3 === 0 ? 0 : 1] * CELL_WIDTH,
      lag:
        CELL_WIDTH *
        (leads
          ? random(0, 0.12) +
            0.08 * (2 + Math.sin(turn * 3 + lobe) + Math.sin(turn * 8 - lobe))
          : random(0.4, 0.8)),
      length,
      width: Math.min(
        length * 0.75,
        (leads ? random(27, 37) : random(20, 28)) * Math.sqrt(spread)
      ),
      heat: leads ? 1 : 0.6,
      phase: random(0, Math.PI * 2),
      shape: random(0, 4)
    }
  }).sort((a, b) => a.direction.y - b.direction.y)

  // Torn pieces left drifting in the wake of the front.
  const wake = Array.from({ length: WAKE_SHREDS }, (_, index) => {
    const angle = index * 2.4 + random(-0.3, 0.3)
    const direction = { x: Math.cos(angle), y: Math.sin(angle) }
    const from = random(0.7, 1) * Math.sqrt((index + 1) / WAKE_SHREDS)
    const distance = CELL_WIDTH * (0.6 + 3.6 * from)
    return {
      direction,
      distance,
      visible: distance < getReach(direction) - 20,
      start:
        (distance / CELL_WIDTH) * FRONT_MS_PER_CELL +
        random(0.5, 1) * FRONT_MS_PER_CELL,
      drift: random(24, 44),
      rise: random(14, 34),
      size: random(14, 24),
      shape: random(0, 4)
    }
  }).filter((shred) => shred.visible)

  // 4) Contact on each enemy hit, smaller on a crowd.
  const cells = getImpactCells(data)
  const contactScale = Phaser.Math.Clamp(1 - (cells.length - 3) * 0.075, 0.7, 1)
  const victims = cells.map((cell) => {
    const [x, y] = transformEntityCoordinates(cell.x, cell.y, flip)
    const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const distance = Math.hypot(cell.x - positionX, cell.y - positionY)
    return {
      sprite,
      fallback: { x, y },
      contact: distance * FRONT_MS_PER_CELL,
      tint: addPokemonTintOverlay(scene, sprite, BURN_TINT),
      petals: Array.from({ length: V_LEANS.length * 2 }, (_, index) => {
        const side = index % 2 === 0 ? -1 : 1
        const lean = side * (V_LEANS[index >> 1] + random(-0.1, 0.1))
        return {
          side,
          heading: { x: Math.sin(lean), y: -Math.cos(lean) },
          length: V_LENGTH * V_LENGTHS[index >> 1] * random(0.9, 1.1),
          width: random(24, 30),
          start: random(0, 30),
          shape: random(0, 4)
        }
      }),
      spikes: Array.from({ length: BLAST_SPIKES }, (_, index) => ({
        angle: ((index + random(-0.3, 0.3)) / BLAST_SPIKES) * Math.PI * 2,
        reach: BLAST_RADIUS * random(0.75, 1.25)
      })),
      shreds: Array.from({ length: SHREDS }, (_, index) => {
        const lean = (index % 2 === 0 ? -1 : 1) * random(0.4, 1.3)
        return {
          heading: { x: Math.sin(lean), y: -Math.cos(lean) },
          from: random(16, 26),
          travel: random(26, 46),
          size: random(11, 16),
          start: random(80, 160),
          shape: random(0, 4)
        }
      })
    }
  })

  const casterTint = addPokemonTintOverlay(scene, casterSprite, CASTER_GLOW)
  const companions: { destroy(): unknown }[] = []
  if (casterTint) companions.push(casterTint)
  for (const victim of victims) if (victim.tint) companions.push(victim.tint)

  // Advances every flame's shape.
  let flicker = 0

  const drawCaster = (elapsed: number) => {
    const caster = getPokemonAnchors(casterSprite, { x: cellX, y: cellY })
    const age = elapsed - eruption
    syncPokemonTintOverlay(
      casterTint,
      casterSprite?.sprite,
      0.55 * getFlashLevel(elapsed, eruption, eruption + 220)
    )

    const sink = 1 - clamp01(age / FEET_FADE)
    for (const flame of feet) {
      const size = sink * clamp01((elapsed / eruption - flame.start) / 0.5)
      drawTornFlame(
        flame.front ? above : below,
        {
          x: caster.x + Math.cos(flame.angle) * 28,
          y:
            caster.y +
            6 +
            Math.sin(flame.angle) * 28 * GROUND_EFFECT_HEIGHT_RATIO
        },
        { x: Math.cos(flame.angle) * 0.4, y: -1 },
        flame.length * size,
        flame.width * size,
        1,
        flame.shape + flicker
      )
    }

    for (const petal of crown) {
      drawBurstFlame(
        petal.front ? above : below,
        {
          x: caster.x + petal.heading.x * 16,
          y: caster.y + 6 + Math.sin(petal.angle) * 8
        },
        petal.heading,
        petal.length * Math.hypot(petal.heading.x, petal.heading.y),
        petal.width,
        (age - petal.start) / CROWN_LIFETIME,
        petal.shape + flicker
      )
    }
  }

  const drawFront = (age: number) => {
    if (age < 0) return
    const radius = (age / FRONT_MS_PER_CELL) * CELL_WIDTH
    for (const flame of front) {
      const distance = radius - flame.lag
      if (distance < flame.from || distance > flame.reach) continue
      const far = clamp01(distance / (FRONT_REACH * CELL_WIDTH))
      // Flares up as it joins and sinks at the edge of the area.
      const size =
        clamp01((distance - flame.from) / (0.7 * CELL_WIDTH)) *
        clamp01((flame.reach - distance) / 40) *
        (1 + 0.12 * Math.sin(age / 22 + flame.phase))
      drawTornFlame(
        below,
        {
          x: origin.x + flame.direction.x * distance,
          y: origin.y + 6 + flame.direction.y * distance
        },
        { x: flame.direction.x * 0.7, y: -1 },
        // Keeps the wall closed as the front grows longer.
        flame.length * size * (1 + 0.25 * far),
        flame.width * size * (1 + 0.4 * far),
        flame.heat * (1 - 0.35 * far),
        flame.shape + flicker
      )
    }
    for (const shred of wake) {
      const progress = (age - shred.start) / WAKE_LIFETIME
      if (progress <= 0 || progress >= 1) continue
      const distance = shred.distance + shred.drift * Quadratic.Out(progress)
      const size = shred.size * (1 - 0.75 * progress)
      drawTornFlame(
        below,
        {
          x: origin.x + shred.direction.x * distance,
          y: origin.y + shred.direction.y * distance - shred.rise * progress
        },
        { x: shred.direction.x, y: -0.8 },
        size * 1.3,
        size,
        0.7 * (1 - progress),
        shred.shape + flicker
      )
    }
  }

  const drawContact = (
    age: number,
    { sprite, fallback, tint, petals, spikes, shreds }: (typeof victims)[number]
  ) => {
    syncPokemonTintOverlay(
      tint,
      sprite?.sprite,
      0.7 * getFlashLevel(age, TINT_PEAK, TINT_END)
    )
    if (age < 0 || age > SHRED_LIFETIME + 160) return
    const target = getPokemonAnchors(sprite, fallback)
    const base = { x: target.x, y: target.y + 6 }

    for (const petal of petals) {
      drawBurstFlame(
        below,
        { x: base.x + petal.side * 8, y: base.y },
        petal.heading,
        petal.length * contactScale,
        petal.width * contactScale,
        (age - petal.start) / V_LIFETIME,
        petal.shape + flicker
      )
    }

    if (age >= BLAST.start && age < BLAST.end) {
      const center = { x: target.x, y: (target.y + target.center) / 2 }
      const grow =
        Math.min(contactScale, BLAST_MAX_SCALE) *
        (0.4 + 0.6 * clamp01((age - BLAST.start) / (BLAST.full - BLAST.start)))
      // The core opens and the spikes fly off instead of fading.
      const open = clamp01((age - BLAST.open) / (BLAST.end - BLAST.open))
      for (const [color, size] of [
        [RED, 1],
        [YELLOW, 0.82],
        [CREAM, 0.45]
      ]) {
        if (open === 0) {
          const points = spikes.flatMap((spike, index) => {
            const next = spikes[(index + 1) % spikes.length]
            const turn = index + 1 === spikes.length ? Math.PI * 2 : 0
            const between = (spike.angle + next.angle + turn) / 2
            return [
              { angle: spike.angle, radius: spike.reach },
              { angle: between, radius: BLAST_RADIUS * 0.45 }
            ]
          })
          fillPixelPolygon(
            above,
            points.map(({ angle, radius }) => ({
              x: center.x + Math.cos(angle) * radius * size * grow,
              y: center.y + Math.sin(angle) * radius * size * grow
            })),
            color
          )
        } else if (color !== CREAM) {
          for (const spike of spikes) {
            const from = spike.reach * (0.5 + 0.7 * open) * grow
            const length = spike.reach * 0.6 * (1 - open) * grow
            const half = 5 * size * (1 - open)
            const cos = Math.cos(spike.angle)
            const sin = Math.sin(spike.angle)
            fillPixelPolygon(
              above,
              [
                {
                  x: center.x + cos * from - sin * half,
                  y: center.y + sin * from + cos * half
                },
                {
                  x: center.x + cos * (from + length),
                  y: center.y + sin * (from + length)
                },
                {
                  x: center.x + cos * from + sin * half,
                  y: center.y + sin * from - cos * half
                }
              ],
              color
            )
          }
        }
      }
    }

    for (const shred of shreds) {
      const progress = (age - shred.start) / SHRED_LIFETIME
      if (progress <= 0 || progress >= 1) continue
      const distance =
        (shred.from + shred.travel * Quadratic.Out(progress)) * contactScale
      const size = shred.size * (1 - progress * 0.7)
      drawTornFlame(
        above,
        {
          x: base.x + shred.heading.x * distance,
          y: base.y - 10 + shred.heading.y * distance
        },
        shred.heading,
        size,
        size * 0.7,
        0.4 * (1 - progress),
        shred.shape + flicker
      )
    }
  }

  const [below, above] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: DURATION,
    delay,
    companions,
    onUpdate: (elapsed) => {
      const age = elapsed - eruption
      flicker = elapsed / FLICKER_MS
      drawFront(age)
      drawCaster(elapsed)
      for (const victim of victims) drawContact(age - victim.contact, victim)
    }
  })
}
