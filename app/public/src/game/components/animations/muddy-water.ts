import Phaser, { type GameObjects } from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import {
  OrientationArray,
  OrientationVector
} from "../../../../../utils/orientation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH, pokemonDepthAtY } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getPokemonAnchors,
  getScalingFactor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; the damage is applied at the cast.
const DURATION = 900
const WELL = 170
const TIDE_START = 120
const TIDE_TRAVEL = 290
// Farthest corner of the 3 cells, reached at the end of the travel.
const TIDE_REACH = 204
// Rounds the far corners of the flood into a fan.
const FAN_RADIUS = 182
const TIDE_EASE = 1.15
const DRAIN = [440, 760]
const VEINS_FADE = [560, 820]

// Everything is drawn on the game's 2 px grid.
const PIXEL = 2
const CREST_HEIGHT = 38
// Distances behind the front of the tide, in px.
const CREST_PEAK = 12
const CREST_LENGTH = 58
const PUDDLE_RADIUS = 36
// The foam pattern slides forward by this many px.
const SLIDE = 62
const PUFF_COUNT = 15
// Half angle of the puffs around the aim.
const PUFF_SPREAD = 1.15
const PUFF_FADE = 260

// Times from here on are relative to each contact.
const SPLASH_PUFFS = 6
const SPLASH_PUFF_LIFETIME = 400
const SPLASH_DROPS = 12
const SPLASH_GRAVITY = 0.0018
const COAT = { rise: 50, hold: 130, end: 450, alpha: 0.72 }

/** Indexes of `COLORS`, as stored in the pixel buffers. */
enum Mud {
  NONE,
  OUTLINE,
  DARK,
  MID,
  LIGHT,
  FOAM_SHADE,
  FOAM,
  FOAM_LIGHT
}
const COLORS = [
  0, 0x33240a, 0x584305, 0x736031, 0x8c7954, 0xa89674, 0xd0bea1, 0xf3e8d0
]
const COAT_COLOR = 0x5e4715

type Point = { x: number; y: number }
type Lobe = { x: number; y: number; radius: number }

const random = Phaser.Math.FloatBetween
const { Linear } = Phaser.Math
const { Cubic, Quadratic, Sine } = Phaser.Math.Easing
const snap = (value: number) => Math.round(value / PIXEL) * PIXEL
const phase = (elapsed: number, [start, end]: number[]) =>
  clamp01((elapsed - start) / (end - start))

/** Smooth random field in [-1, 1], one new draw per call. */
function createNoise() {
  const size = 32
  const lattice = Float32Array.from({ length: size * size }, () =>
    random(-1, 1)
  )
  const at = (x: number, y: number) =>
    lattice[(y & (size - 1)) * size + (x & (size - 1))]
  return (x: number, y: number) => {
    const column = Math.floor(x)
    const row = Math.floor(y)
    const u = Phaser.Math.SmoothStep(x - column, 0, 1)
    const v = Phaser.Math.SmoothStep(y - row, 0, 1)
    return Linear(
      Linear(at(column, row), at(column + 1, row), u),
      Linear(at(column, row + 1), at(column + 1, row + 1), u),
      v
    )
  }
}

/** Cells of the server's `getCellsInFront`: the aimed one first, then its sides. */
function getFrontCells(x: number, y: number, dx: number, dy: number) {
  const aim = OrientationArray.findIndex((orientation) => {
    const [vx, vy] = OrientationVector[orientation]
    return vx === dx && vy === dy
  })
  return [0, 1, 7]
    .map((turn) => OrientationVector[OrientationArray[(aim + turn) % 8]])
    .map(([vx, vy]) => ({ x: x + vx, y: y + vy }))
    .filter((cell) => isBoardCell(cell.x, cell.y))
}

/** Signed distance to a rounded box, negative inside. */
function getBoxDistance(
  x: number,
  y: number,
  halfWidth: number,
  halfHeight: number,
  corner: number
) {
  const dx = Math.abs(x) - halfWidth + corner
  const dy = Math.abs(y) - halfHeight + corner
  return (
    Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
    Math.min(Math.max(dx, dy), 0) -
    corner
  )
}

/** Union of two signed distances with a rounded inner corner. */
function blendDistances(a: number, b: number, radius: number) {
  const h = Math.max(radius - Math.abs(a - b), 0) / radius
  return Math.min(a, b) - (h * h * radius) / 4
}

/** Time at which the front of the tide has covered `distance` px, at most its reach. */
function getArrival(distance: number) {
  return (
    TIDE_START + TIDE_TRAVEL * clamp01(distance / TIDE_REACH) ** (1 / TIDE_EASE)
  )
}

/**
 * Flooded area around the caster on a 2 px grid: distances and patterns of
 * every pixel, computed once per cast.
 */
function createFlood(origin: Point, aim: Point, cells: Point[]) {
  const margin = 12
  const headroom = CREST_HEIGHT + 14
  const xs = [origin.x, ...cells.map(({ x }) => x)]
  const ys = [origin.y, ...cells.map(({ y }) => y)]
  const left = snap(Math.min(...xs) - CELL_WIDTH / 2 - margin)
  const top = snap(Math.min(...ys) - CELL_HEIGHT / 2 - margin - headroom)
  const columns = Math.ceil(
    (Math.max(...xs) + CELL_WIDTH / 2 + margin - left) / PIXEL
  )
  const rows = Math.ceil(
    (Math.max(...ys) + CELL_HEIGHT / 2 + margin - top) / PIXEL
  )
  const edgeNoise = createNoise()
  const veinNoise = createNoise()
  const warpNoise = createNoise()
  const toneNoise = createNoise()
  const length = columns * rows
  // The cells, plus the joints between them so that they read as one flood.
  const [aimed, ...sides] = cells
  const joints = aimed
    ? [{ x: origin.x, y: origin.y }, ...sides].map(({ x, y }) => ({
        x: (x + aimed.x) / 2,
        y: (y + aimed.y) / 2
      }))
    : []
  const boxes = [
    ...cells.map((cell) => ({ ...cell, width: 45, height: 45 })),
    ...joints.map((joint, index) => ({
      ...joint,
      width: index === 0 ? 40 : 45,
      height: index === 0 ? 40 : 45
    }))
  ]
  const area = {
    left,
    top,
    columns,
    rows,
    /** Signed distance to the edge of the flooded cells, negative inside. */
    edge: new Float32Array(length),
    /** Distance from the caster, uneven along the front. */
    distance: new Float32Array(length),
    /** Distance to the center of the puddle under the caster, on the ground. */
    puddle: new Float32Array(length),
    /** Order in which the pixels dry up, in ]0, 1]. */
    dry: new Float32Array(length),
    /** 1 in front of the caster, 0 behind it: the crest only rises forward. */
    forward: new Float32Array(length),
    /** Height variation of the crest. */
    lump: new Float32Array(length),
    /** Distance to the nearest foam vein and tone of the mud at a grid point. */
    getPattern: (column: number, row: number) => {
      const x = (left + column * PIXEL) / 34
      const y = (top + row * PIXEL) / 21
      const warp = warpNoise(x * 0.9, y * 0.9) * 0.9
      const vein =
        veinNoise(x + warp, y - warp * 0.6) * 0.75 +
        veinNoise(x * 2.1 + 9, y * 2.1 + warp) * 0.25
      return { vein: Math.abs(vein), tone: toneNoise(x * 1.3, y * 1.3 + warp) }
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = left + column * PIXEL
      const y = top + row * PIXEL
      const index = row * columns + column
      const distance = Math.hypot(x - origin.x, y - origin.y)
      let edge = getBoxDistance(x - origin.x, y - origin.y, 36, 24, 22)
      for (const box of boxes) {
        edge = blendDistances(
          edge,
          getBoxDistance(x - box.x, y - box.y, box.width, box.height, 22),
          30
        )
      }
      edge = Math.max(edge, distance - FAN_RADIUS)
      area.edge[index] = edge + edgeNoise(x / 22, y / 16) * 6
      const lump = edgeNoise(x / 17 + 11, y / 17)
      area.lump[index] = lump
      area.distance[index] = distance + lump * 9
      area.forward[index] = clamp01(
        (((x - origin.x) * aim.x + (y - origin.y) * aim.y) /
          Math.max(1, distance)) *
          3 +
          0.2
      )
      area.puddle[index] =
        Math.hypot(x - origin.x, (y - origin.y) / GROUND_EFFECT_HEIGHT_RATIO) +
        edgeNoise(x / 14, y / 9 + 7) * 4
      const along =
        ((x - origin.x) * aim.x + (y - origin.y) * aim.y) / TIDE_REACH
      // The side of the caster dries first, in uneven patches.
      area.dry[index] = Phaser.Math.Clamp(
        0.35 + along * 0.35 + toneNoise(x / 26 + 5, y / 17) * 0.4,
        0.08,
        1
      )
    }
  }
  return area
}

/** Foam puff: small lobes around a core, for a cauliflower outline. */
function createLobes() {
  const count = 6
  const turn = random(0, Math.PI * 2)
  return Array.from({ length: count }, (_, index): Lobe => {
    const angle = turn + ((index + random(-0.25, 0.25)) / count) * Math.PI * 2
    return {
      x: Math.cos(angle) * random(0.55, 0.72),
      y: Math.sin(angle) * random(0.42, 0.58),
      radius: random(0.24, 0.42)
    }
  })
}

function drawPuff(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  lobes: Lobe[]
) {
  if (radius < 3) return
  const rim = PIXEL / radius
  const reach = Math.ceil((radius + PIXEL) / PIXEL)
  const centerX = snap(x)
  const centerY = snap(y)
  const colorAt = (column: number, row: number) => {
    const px = (column * PIXEL) / radius
    const py = (row * PIXEL) / radius
    let distance = Math.hypot(px, py) - 0.5
    for (const lobe of lobes) {
      distance = Math.min(
        distance,
        Math.hypot(px - lobe.x, py - lobe.y) - lobe.radius
      )
    }
    if (distance > rim) return -1
    if (distance > 0) return Mud.LIGHT
    if (py > 0.3 && distance > -rim * 1.5) return Mud.FOAM_SHADE
    return py < -0.05 && distance < -rim ? Mud.FOAM_LIGHT : Mud.FOAM
  }
  for (let row = -reach; row <= reach; row++) {
    let start = -reach
    let color = colorAt(start, row)
    for (let column = -reach + 1; column <= reach + 1; column++) {
      const next = column > reach ? -1 : colorAt(column, row)
      if (next === color) continue
      if (color > 0) {
        graphics.fillStyle(COLORS[color], 1)
        graphics.fillRect(
          centerX + start * PIXEL,
          centerY + row * PIXEL,
          (column - start) * PIXEL,
          PIXEL
        )
      }
      start = column
      color = next
    }
  }
}

/**
 * Splash drop: a round head and the shorter tail it leaves along its path. No
 * dark rim: rimmed drops clump into what looks like logs on the flood.
 */
function drawDrop(
  graphics: GameObjects.Graphics,
  path: Point[],
  size: number,
  foam: boolean
) {
  const [body, shade] = foam
    ? [Mud.FOAM, Mud.FOAM_SHADE]
    : [Mud.LIGHT, Mud.DARK]
  path.forEach(({ x, y }, index) => {
    const width = size - index * PIXEL
    if (width < PIXEL) return
    const left = snap(x - width / 2)
    const top = snap(y - width / 2)
    graphics.fillStyle(COLORS[body], 1)
    graphics.fillRect(left, top, width, width)
    if (index > 0) return
    graphics.fillRect(left + PIXEL, top - PIXEL, width - PIXEL * 2, PIXEL)
    graphics.fillStyle(COLORS[shade], 1)
    graphics.fillRect(left + PIXEL, top + width, width - PIXEL * 2, PIXEL)
    graphics.fillRect(left + width - PIXEL, top + PIXEL, PIXEL, width - PIXEL)
  })
}

/** Muddy flood bursting from the caster over the 3 cells in front of it. */
export const muddyWaterAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  orientation,
  flip,
  delay,
  ap,
  data
}) => {
  const hasAim =
    isBoardCell(targetX, targetY) &&
    (targetX !== positionX || targetY !== positionY)
  const [aimX, aimY] = hasAim
    ? [Math.sign(targetX - positionX), Math.sign(targetY - positionY)]
    : OrientationVector[orientation]
  const toWorld = ({ x, y }: Point) => {
    const [worldX, worldY] = transformEntityCoordinates(x, y, flip)
    return { x: worldX, y: worldY }
  }
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const casterCell = toWorld({ x: positionX, y: positionY })
  const origin = getPokemonAnchors(caster, casterCell)
  // Crest, foam and splashes grow with the power; the flooded cells do not.
  const scale = getScalingFactor(caster, ap)

  const cells = getFrontCells(positionX, positionY, aimX, aimY).map(toWorld)
  const aimCell = toWorld({ x: positionX + aimX, y: positionY + aimY })
  const aimLength = Math.hypot(
    aimCell.x - casterCell.x,
    aimCell.y - casterCell.y
  )
  const aim = {
    x: (aimCell.x - casterCell.x) / aimLength,
    y: (aimCell.y - casterCell.y) / aimLength
  }
  const flood = createFlood(origin, aim, cells)
  const { left, top, columns, rows } = flood

  // The pattern slides with the tide: precompute it over the whole slide.
  const slideMargin = SLIDE / PIXEL
  const slideColumns = columns + slideMargin * 2
  const slideRows = rows + slideMargin * 2
  const veins = new Float32Array(slideColumns * slideRows)
  const tones = new Float32Array(slideColumns * slideRows)
  for (let row = 0; row < slideRows; row++) {
    for (let column = 0; column < slideColumns; column++) {
      const { vein, tone } = flood.getPattern(
        column - slideMargin,
        row - slideMargin
      )
      veins[row * slideColumns + column] = vein
      tones[row * slideColumns + column] = tone
    }
  }

  // A standing crest is cut in bands of rows, each at the depth of the Pokemon
  // standing there: it hides those behind it and passes behind those in front.
  const standing = [
    ...new Set([casterCell, ...cells].map(({ y }) => Math.round(y)))
  ].sort((a, b) => a - b)
  const bandDepths = [
    pokemonDepthAtY(standing[0] - CELL_HEIGHT / 2),
    ...standing.map((y) => pokemonDepthAtY(y + CELL_HEIGHT / 2))
  ]
  const bandBuffers = bandDepths.map(() => new Uint8Array(columns * rows))
  const groundBuffer = new Uint8Array(columns * rows)
  const getBand = (y: number) =>
    standing.filter((standingY) => y > standingY).length

  function drawBuffer(graphics: GameObjects.Graphics, buffer: Uint8Array) {
    for (let row = 0; row < rows; row++) {
      let start = 0
      let color = buffer[row * columns]
      for (let column = 1; column <= columns; column++) {
        const next = column < columns ? buffer[row * columns + column] : -1
        if (next === color) continue
        if (color > 0) {
          graphics.fillStyle(COLORS[color], 1)
          graphics.fillRect(
            left + start * PIXEL,
            top + row * PIXEL,
            (column - start) * PIXEL,
            PIXEL
          )
        }
        start = column
        color = next
      }
    }
  }

  // Foam puffs riding the crest, each along its own ray up to the flood's edge.
  const puffCount = Math.max(5, Math.round(PUFF_COUNT * scale))
  const puffs = Array.from({ length: puffCount }, (_, index) => {
    const angle =
      Math.atan2(aim.y, aim.x) +
      ((index + 0.5 + random(-0.3, 0.3)) / puffCount - 0.5) * 2 * PUFF_SPREAD
    const direction = { x: Math.cos(angle), y: Math.sin(angle) }
    let reach = 0
    for (let distance = 8; distance < TIDE_REACH; distance += 4) {
      const column = Math.round(
        (origin.x + direction.x * distance - left) / PIXEL
      )
      const row = Math.round((origin.y + direction.y * distance - top) / PIXEL)
      if (column < 0 || column >= columns || row < 0 || row >= rows) break
      if (flood.edge[row * columns + column] < -12) reach = distance
    }
    return {
      direction,
      reach,
      behind: random(0, 20),
      radius: random(8, 13),
      hop: random(3, 10),
      wobble: random(0, Math.PI * 2),
      lobes: createLobes()
    }
  }).filter(({ reach }) => reach > 40)

  const targetCells = Array.isArray(data?.targets)
    ? getImpactCells(data)
    : hasAim
      ? [{ x: targetX, y: targetY }]
      : []
  const victims = targetCells.map((cell) => {
    const pokemon = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const fallback = toWorld(cell)
    const ground = getPokemonAnchors(pokemon, fallback)
    const splashPuffs = Math.max(4, Math.round(SPLASH_PUFFS * scale))
    const drops = Math.max(6, Math.round(SPLASH_DROPS * scale))
    const turn = random(0, Math.PI * 2)
    return {
      pokemon,
      fallback,
      contact: getArrival(
        Math.hypot(ground.x - origin.x, ground.y - origin.y) + CREST_PEAK / 2
      ),
      coat: addPokemonTintOverlay(scene, pokemon, COAT_COLOR),
      puffs: Array.from({ length: splashPuffs }, (_, index) => {
        const angle = turn + (index / splashPuffs) * Math.PI * 2
        return {
          x: Math.cos(angle),
          y: Math.sin(angle),
          distance: random(24, 32),
          radius: random(8, 12),
          hop: random(8, 18),
          start: random(0, 40),
          lobes: createLobes()
        }
      }),
      drops: Array.from({ length: drops }, (_, index) => ({
        start: random(0, 50),
        offset: (index % 2 === 0 ? -1 : 1) * random(8, 20),
        vx: (index % 2 === 0 ? -1 : 1) * random(0.03, 0.16),
        vy: -random(0.34, 0.58) * (0.7 + 0.3 * scale),
        landing: random(0, 14),
        foam: index % 4 < 2,
        size: index % 2 === 0 ? 6 : 8
      }))
    }
  })

  /** Color of the flood's surface at a pixel of the grid. */
  function getSurface(index: number, sliding: number, width: number) {
    const vein = veins[sliding]
    if (vein < width) return Mud.FOAM
    if (vein < width + 0.045) return Mud.LIGHT
    return tones[sliding] + flood.lump[index] * 0.3 > 0.1 ? Mud.MID : Mud.DARK
  }

  const layers = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.HIT_FX_BELOW_POKEMON,
      ...bandDepths,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    companions: victims.map(({ coat }) => coat),
    onUpdate: (elapsed) => {
      const [ground, back, ...others] = layers
      const front = others[others.length - 1]
      drawFlood(ground, others, elapsed)
      drawCrestPuffs(others, elapsed)
      for (const victim of victims) {
        drawSplash(victim, back, front, elapsed - victim.contact)
      }
    }
  })

  function drawFlood(
    ground: GameObjects.Graphics,
    bands: GameObjects.Graphics[],
    elapsed: number
  ) {
    groundBuffer.fill(Mud.NONE)
    bandBuffers.forEach((buffer) => buffer.fill(Mud.NONE))

    const travel = clamp01((elapsed - TIDE_START) / TIDE_TRAVEL)
    // Runs past the last corner so that the whole crest reaches the edge.
    const tide =
      elapsed < TIDE_START
        ? -1
        : travel < 1
          ? TIDE_REACH * travel ** TIDE_EASE
          : TIDE_REACH + (elapsed - TIDE_START - TIDE_TRAVEL) * 0.8
    const crest = CREST_HEIGHT * scale * clamp01((elapsed - TIDE_START) / 90)
    const puddle = PUDDLE_RADIUS * Cubic.Out(clamp01(elapsed / WELL))
    // Mud welling up in a low crown around the caster's feet.
    const well = 16 * scale * Math.sin(Math.PI * clamp01(elapsed / (WELL + 60)))
    const drain = Sine.InOut(phase(elapsed, DRAIN)) * 1.15
    const fade = phase(elapsed, VEINS_FADE)
    const veinWidth = 0.09

    const slide = SLIDE * (1 - Math.exp(-Math.max(0, elapsed - 60) / 260))
    const slideColumn = Math.round((aim.x * slide) / PIXEL)
    const slideRow = Math.round((aim.y * slide) / PIXEL)

    for (let row = 0; row < rows; row++) {
      const buffer = bandBuffers[getBand(top + row * PIXEL)]
      for (let column = 0; column < columns; column++) {
        const index = row * columns + column
        const behind = tide - flood.distance[index]
        const inTide = behind > 0 && flood.edge[index] < 0
        const inPuddle = flood.puddle[index] < puddle
        if (!inTide && !inPuddle) continue

        const sliding =
          (row - slideRow + slideMargin) * slideColumns +
          (column - slideColumn + slideMargin)
        let color = getSurface(index, sliding, veinWidth)
        const shore = Math.max(
          Math.min(-flood.edge[index], behind),
          (puddle - flood.puddle[index]) * GROUND_EFFECT_HEIGHT_RATIO
        )
        if (shore < 3) color = Mud.OUTLINE
        else if (shore < 7 && color !== Mud.FOAM) color = Mud.LIGHT

        // The mud dries up in patches with a pale rim; the foam lasts longer.
        const wet = flood.dry[index] - drain
        const foam = veins[sliding] < veinWidth && flood.dry[index] > fade
        if (wet > 0.05 || foam) groundBuffer[index] = foam ? Mud.FOAM : color
        else if (wet > 0) groundBuffer[index] = Mud.LIGHT

        // Height of the water, from the crest then from the crown.
        let height = 0
        let share = 0
        if (inTide && behind < CREST_LENGTH && crest > 0) {
          share =
            behind < CREST_PEAK
              ? Sine.Out(behind / CREST_PEAK)
              : (1 - (behind - CREST_PEAK) / (CREST_LENGTH - CREST_PEAK)) ** 1.6
          height =
            crest *
            share *
            flood.forward[index] *
            clamp01(-flood.edge[index] / 22) *
            (0.85 + 0.3 * flood.lump[index])
          // Dark face, foam on the ridge, then the marbled back slope.
          const ridge = behind - CREST_PEAK - flood.lump[index] * 7
          if (share < 0.5 && behind < CREST_PEAK) color = Mud.DARK
          else if (share < 0.85 && behind < CREST_PEAK) color = Mud.MID
          else if (flood.edge[index] > -16 && ridge < 9)
            color = ridge < 2 ? Mud.FOAM : Mud.MID
          else if (ridge < 1) color = Mud.FOAM_LIGHT
          else if (ridge < 5) color = Mud.FOAM
          else if (ridge < 9) color = Mud.LIGHT
        }
        if (inPuddle && well > 1) {
          const ring = 1 - Math.abs(puddle - 7 - flood.puddle[index]) / 7
          const crown = well * ring * (0.8 + 0.6 * flood.lump[index])
          if (ring > 0 && crown > height) {
            height = crown
            color = ring > 0.75 ? Mud.FOAM : ring > 0.4 ? Mud.LIGHT : Mud.DARK
          }
        }
        const tall = Math.round(height / PIXEL)
        if (tall < 1) continue
        for (let up = Math.max(0, row - tall); up <= row; up++) {
          buffer[up * columns + column] = color
        }
      }
    }
    drawBuffer(ground, groundBuffer)
    bandBuffers.forEach((buffer, band) => drawBuffer(bands[band], buffer))
  }

  function drawCrestPuffs(bands: GameObjects.Graphics[], elapsed: number) {
    const front =
      TIDE_REACH * clamp01((elapsed - TIDE_START) / TIDE_TRAVEL) ** TIDE_EASE
    if (elapsed < TIDE_START + 30) return
    for (const puff of puffs) {
      const landing = getArrival(puff.reach)
      const sinking = clamp01((elapsed - landing) / PUFF_FADE)
      if (sinking >= 1) continue
      const distance = Math.max(0, Math.min(front, puff.reach) - puff.behind)
      const x = origin.x + puff.direction.x * distance
      const y = origin.y + puff.direction.y * distance
      // Hidden where its ray crosses dry ground, beside the caster.
      const column = Math.round((x - left) / PIXEL)
      const row = Math.round((y - top) / PIXEL)
      const inside = -flood.edge[row * columns + column]
      const grow =
        clamp01((elapsed - TIDE_START - 30) / 90) * clamp01(inside / 10)
      const lift =
        CREST_HEIGHT *
          scale *
          grow *
          clamp01(inside / 30) *
          (1 - Quadratic.In(sinking)) *
          0.8 +
        puff.hop * Math.abs(Math.sin(puff.wobble + elapsed / 70))
      drawPuff(
        bands[getBand(y)],
        x,
        y - lift,
        puff.radius * grow * (1 - Quadratic.In(sinking)),
        puff.lobes
      )
    }
  }

  function drawSplash(
    victim: (typeof victims)[number],
    back: GameObjects.Graphics,
    front: GameObjects.Graphics,
    age: number
  ) {
    const { pokemon, coat } = victim
    if (age <= 0) return
    const { x, y, top: bodyTop } = getPokemonAnchors(pokemon, victim.fallback)

    // Mud coat covering the body, then running down it.
    const source = pokemon?.sprite
    syncPokemonTintOverlay(
      coat,
      source,
      age < COAT.end
        ? COAT.alpha * clamp01(age / COAT.rise) * (source?.alpha ?? 1)
        : 0
    )
    const run = Sine.In(phase(age, [COAT.hold, COAT.end]))
    if (coat?.visible) {
      const { realWidth, realHeight } = coat.frame
      const { y: frameTop, height } = coat.frame
      const cropTop = run > 0 ? frameTop + height * run : 0
      coat.setCrop(0, cropTop, realWidth, realHeight - cropTop)
    }
    if (run > 0 && run < 1) {
      const line = Linear(bodyTop, y, run)
      for (const [offset, tall] of [
        [-10, 6],
        [4, 10],
        [12, 4]
      ]) {
        front.fillStyle(COLORS[Mud.DARK], 1)
        front.fillRect(snap(x + offset), snap(line), 4, tall)
      }
    }

    for (const puff of victim.puffs) {
      const progress = (age - puff.start) / SPLASH_PUFF_LIFETIME
      if (progress <= 0 || progress >= 1) continue
      const spread = puff.distance * Cubic.Out(progress)
      const size = clamp01(progress * 8) * (1 - Quadratic.In(clamp01(progress)))
      drawPuff(
        puff.y < -0.2 ? back : front,
        x + puff.x * spread,
        y +
          puff.y * spread * GROUND_EFFECT_HEIGHT_RATIO -
          puff.hop * Math.sin(Math.PI * progress),
        puff.radius * size,
        puff.lobes
      )
    }

    for (const drop of victim.drops) {
      const time = age - drop.start
      if (time <= 0) continue
      const getPoint = (at: number) => ({
        x: x + drop.offset + drop.vx * at,
        y: y - 14 + drop.vy * at + SPLASH_GRAVITY * at * at
      })
      if (getPoint(time).y > y + drop.landing) continue
      drawDrop(
        front,
        [0, 12, 22].map((late) => getPoint(Math.max(0, time - late))),
        drop.size,
        drop.foam
      )
    }
  }
}
