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
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getPokemonAnchors,
  getScalingFactor,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; the field effects are applied at the cast.
const DURATION = 880
const PULSE = 200
// Allies that just received their field pulse after those that spread it.
const SPREAD_PULSE = 320

// Caster bubble, closing until its pulse.
const BUBBLE_RADIUS = [48, 24]
const SHARD_COUNT = 6
const SHARD_LIFETIME = 130

// Times from here on are relative to each ally's pulse.
const CURTAIN_RADIUS = 32
const COLUMN_WIDTH = 4
const CURTAIN_GROW = 90
const CURTAIN_FALL = [160, 420]
const CURTAIN_FALL_TIME = 170
// Shares of the body height, behind and in front of it.
const CURTAIN_HEIGHTS = [0.8, 0.28]
// Kept lower on the allies that just received their field, often the most.
const SPREAD_CURTAIN = 0.75
const RING_RADIUS = [16, 44]
const RING_LIFETIME = 230
const TINT = { peak: 60, end: 260, alpha: 0.4 }

const LEAF_COUNT = 4
const LEAF_LIFETIME = 440
const SPARK_COUNT = 5
const SPARK_LIFETIME = 110
// Sideways offsets of a bolt's joints, in px.
const SPARK_BENDS = [-2, 6, -5, 5, -3]
const HOOP_COUNT = 4
const HOOP_LIFETIME = 430
const STAR_COUNT = 4
const STAR_LIFETIME = 260
const SHIELD = { close: 170, pop: 400, end: 510 }

const WHITE = 0xffffff
const LEAF_OUTLINE = 0x0e5422
const LEAF = 0x2cbf3c
const LEAF_LIGHT = 0xc9ff5c
const SPARKS = [
  { outline: 0x8a5600, color: 0xffd91f },
  { outline: 0x17608f, color: 0x5ceaff }
]
const HOOP_OUTLINE = 0x5a24a0
const HOOPS = [0xc678ff, 0xff74d4, 0x8a8cff]
const STARS = [0xff7dc0, 0x5fe6c4, 0x7cc4ff]

const FIELDS = {
  grassField: {
    glow: 0x6cd81c,
    mid: 0xc6fa3a,
    core: 0xfaffd6,
    drawEffect: createLeaves
  },
  electricField: {
    glow: 0xffe23c,
    mid: 0xfff68a,
    core: 0xfffde2,
    drawEffect: createSparks
  },
  psychicField: {
    glow: 0x9c3ce0,
    mid: 0xe48cff,
    core: 0xfdeeff,
    drawEffect: createHoops
  },
  fairyField: {
    glow: 0xff7ab4,
    mid: 0xffc2de,
    core: 0xffffff,
    drawEffect: createShield
  }
}

type Field = keyof typeof FIELDS
type Anchors = ReturnType<typeof getPokemonAnchors>
type Layers = { back: GameObjects.Graphics; front: GameObjects.Graphics }
/** Draws a field's effect at `age` ms after the pulse, on a body `height` px tall. */
type DrawEffect = (
  layers: Layers,
  anchors: Anchors,
  height: number,
  age: number
) => void

const random = Phaser.Math.FloatBetween
const { Cubic, Quadratic } = Phaser.Math.Easing
const { Linear } = Phaser.Math
const snap = (value: number) => Math.round(value / 2) * 2
const point = (x: number, y: number) => new Phaser.Math.Vector2(x, y)

/** Elliptical ring in 2 px rows; a thickness above the radius fills it. */
export function fillPixelRing(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  thickness: number,
  color: number,
  alpha = 1
) {
  if (radiusX < 1 || radiusY < 1 || thickness <= 0 || alpha <= 0) return
  const innerX = radiusX - thickness
  const innerY = radiusY - thickness * Math.min(1, radiusY / radiusX)
  const span = (row: number, rx: number, ry: number) =>
    rx > 0 && Math.abs(row) < ry ? rx * Math.sqrt(1 - (row / ry) ** 2) : 0
  graphics.fillStyle(color, alpha)
  for (let row = 1 - snap(radiusY); row < radiusY; row += 2) {
    const outer = snap(span(row, radiusX, radiusY))
    const inner = Math.min(outer - 2, snap(span(row, innerX, innerY)))
    if (outer <= 0) continue
    const top = snap(y + row - 1)
    if (inner <= 0) {
      graphics.fillRect(snap(x) - outer, top, outer * 2, 2)
    } else {
      graphics.fillRect(snap(x) - outer, top, outer - inner, 2)
      graphics.fillRect(snap(x) + inner, top, outer - inner, 2)
    }
  }
}

/** Grass Field, healing: leaves climb around the body. */
function createLeaves(scale: number): DrawEffect {
  const leaves = Array.from(
    { length: Math.round(LEAF_COUNT * scale) },
    (_, index) => ({
      start: 20 + index * 30,
      angle: index * 2.4 + random(-0.3, 0.3),
      turn: random(2.4, 3.4),
      size: random(8, 10),
      climb: random(0.9, 1.35),
      tilt: random(-0.5, 0.5)
    })
  )
  return ({ back, front }, { x, y }, height, age) => {
    for (const leaf of leaves) {
      const progress = (age - leaf.start) / LEAF_LIFETIME
      if (progress <= 0 || progress >= 1) continue
      const angle = leaf.angle + leaf.turn * progress
      // Wide enough to keep small bodies readable.
      const radius = (33 + 10 * progress) * scale
      const centerX = x + Math.cos(angle) * radius
      const centerY =
        y +
        Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO -
        leaf.climb * scale * height * Quadratic.Out(progress)
      const heading = -Math.PI / 2 + leaf.tilt - Math.sin(angle) * 0.7
      const size =
        leaf.size * clamp01(progress * 6) * clamp01((1 - progress) * 4)
      const place = (along: number, across: number) =>
        point(
          centerX + Math.cos(heading) * along - Math.sin(heading) * across,
          centerY + Math.sin(heading) * along + Math.cos(heading) * across
        )
      const blade = (grow: number) => [
        place(-size - grow, 0),
        place(-size * 0.4, -size * 0.5 - grow),
        place(size * 0.35, -size * 0.45 - grow),
        place(size + grow, size * 0.2),
        place(size * 0.3, size * 0.4 + grow),
        place(-size * 0.4, size * 0.35 + grow)
      ]
      const layer = Math.sin(angle) < 0 ? back : front
      layer.fillStyle(LEAF_OUTLINE, 1)
      layer.fillPoints(blade(2), true)
      layer.fillStyle(LEAF, 1)
      layer.fillPoints(blade(0), true)
      layer.fillStyle(LEAF_LIGHT, 1)
      layer.fillPoints(
        [
          place(-size * 0.7, 0),
          place(-size * 0.3, -size * 0.36),
          place(size * 0.35, -size * 0.32),
          place(size * 0.8, size * 0.1)
        ],
        true
      )
    }
  }
}

/** Electric Field, speed: short bolts strike higher and higher along the body. */
function createSparks(scale: number): DrawEffect {
  const sparks = Array.from(
    { length: Math.round(SPARK_COUNT * scale) },
    (_, index) => ({
      start: 20 + index * 80,
      side: index % 2 === 0 ? -1 : 1,
      distance: random(24, 38),
      height: 0.1 + (index / SPARK_COUNT) * 1.15,
      angle: random(-0.55, 0.55),
      length: random(32, 40),
      front: index % 3 !== 1,
      style: SPARKS[index % 3 === 2 ? 1 : 0]
    })
  )
  return ({ back, front }, { x, y }, height, age) => {
    for (const spark of sparks) {
      const progress = (age - spark.start) / SPARK_LIFETIME
      if (progress <= 0 || progress >= 1) continue
      const centerX = x + spark.side * spark.distance * scale
      const centerY = y - spark.height * scale * height
      const heading = Math.PI / 2 + spark.side * 0.35 + spark.angle
      const points = SPARK_BENDS.map((bend, index) => {
        const along = (index / (SPARK_BENDS.length - 1) - 0.5) * spark.length
        const across = bend * spark.side
        return point(
          snap(
            centerX + Math.cos(heading) * along - Math.sin(heading) * across
          ),
          snap(centerY + Math.sin(heading) * along + Math.cos(heading) * across)
        )
      })
      const thin = progress > 0.7 ? 0.5 : 1
      const layer = spark.front ? front : back
      for (const [width, color] of [
        [7, spark.style.outline],
        [4, spark.style.color],
        [2, WHITE]
      ]) {
        layer.lineStyle(width * thin, color, 1)
        layer.strokePoints(points, false)
      }
    }
  }
}

/** Psychic Field, PP: small hoops tumble as they float up. */
function createHoops(scale: number): DrawEffect {
  const hoops = Array.from(
    { length: Math.round(HOOP_COUNT * scale) },
    (_, index) => ({
      start: 20 + index * 34,
      dx: (index % 2 === 0 ? -1 : 1) * (14 + ((index * 11) % 27)),
      bottom: random(0, 14),
      climb: random(0.8, 1.35),
      radius: random(9, 12),
      phase: random(0, Math.PI * 2),
      front: index % 3 !== 1,
      color: HOOPS[index % HOOPS.length]
    })
  )
  return ({ back, front }, { x, y }, height, age) => {
    for (const hoop of hoops) {
      const progress = (age - hoop.start) / HOOP_LIFETIME
      if (progress <= 0 || progress >= 1) continue
      const radius =
        hoop.radius * clamp01(progress * 5) * clamp01((1 - progress) * 4)
      const width = radius * (0.78 + 0.22 * Math.sin(hoop.phase + age / 90))
      const centerX = x + hoop.dx * scale * (1 + 0.25 * progress)
      const centerY =
        y - hoop.bottom - hoop.climb * scale * height * Quadratic.Out(progress)
      const layer = hoop.front ? front : back
      fillPixelRing(
        layer,
        centerX,
        centerY,
        width + 2,
        radius + 2,
        4,
        HOOP_OUTLINE
      )
      fillPixelRing(layer, centerX, centerY, width, radius, 3, hoop.color)
    }
  }
}

/** Misty Field, shield: a bubble closes on the body among twinkling stars. */
function createShield(scale: number): DrawEffect {
  const stars = Array.from(
    { length: Math.round(STAR_COUNT * scale) },
    (_, index) => ({
      start: 40 + index * 70,
      angle: index * 2.4 + random(-0.3, 0.3),
      distance: random(1, 1.35),
      size: random(7, 11),
      color: STARS[index % STARS.length]
    })
  )
  return ({ front }, { x, center }, height, age) => {
    // Half scaled: the bubble has to enclose the body.
    const radius = Math.max(34, height * 0.62) * (0.5 + 0.5 * scale)
    if (age < SHIELD.end) {
      const pop = clamp01((age - SHIELD.pop) / (SHIELD.end - SHIELD.pop))
      const size =
        radius *
        (Linear(1.7, 1, Cubic.Out(clamp01(age / SHIELD.close))) + 0.15 * pop)
      const thin = 1 - pop
      fillPixelRing(front, x, center, size, size, size, 0xffb4da, 0.14 * thin)
      fillPixelRing(front, x, center, size, size, 4 * scale * thin, 0xff74b6)
      fillPixelRing(front, x, center, size - 2, size - 2, 2 * thin, 0xffeaf6)
    }
    for (const star of stars) {
      const progress = (age - star.start) / STAR_LIFETIME
      if (progress <= 0 || progress >= 1) continue
      const size = star.size * Math.sin(Math.PI * progress) ** 0.6
      const starX = x + Math.cos(star.angle) * radius * star.distance
      const starY =
        center + Math.sin(star.angle) * radius * star.distance - 8 * progress
      drawFourPointStar(front, starX, starY, size + 3, star.color, 1)
      drawFourPointStar(front, starX, starY, size, WHITE, 1)
    }
  }
}

/** The caster gathers its field, which then pulses under every ally that has one. */
export const terrainPulseAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  flip,
  delay,
  ap,
  data
}) => {
  const cells: { x: number; y: number; field?: string; spread?: boolean }[] =
    getImpactCells(data, "allies")
  // The caster always has a field, at least the Grass Field it just gained.
  if (!cells.some(({ x, y }) => x === positionX && y === positionY))
    cells.push({ x: positionX, y: positionY })

  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  // Motifs keep their readable pixel size: a smaller effect has fewer of them.
  const scale = getScalingFactor(caster, ap)
  const columnCount = Math.round((CURTAIN_RADIUS * scale * 2) / COLUMN_WIDTH)
  const curtainRadius = (columnCount * COLUMN_WIDTH) / 2

  const units = cells.map((cell) => {
    const [x, y] = transformEntityCoordinates(cell.x, cell.y, flip)
    const pokemon = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const colors = FIELDS[cell.field as Field] ?? FIELDS.grassField
    const rest = getPokemonAnchors(pokemon, { x, y })
    return {
      isCaster: cell.x === positionX && cell.y === positionY,
      fallback: { x, y },
      pokemon,
      colors,
      // Body height that the effect climbs, times `scale`.
      height: Phaser.Math.Clamp(rest.y - rest.top, 44, 80),
      pulse: cell.spread ? SPREAD_PULSE : PULSE,
      // Not multiplied: a lower curtain would hide behind the body.
      curtain: Math.min(scale, cell.spread ? SPREAD_CURTAIN : 1),
      tint: addPokemonTintOverlay(scene, pokemon, colors.mid),
      drawEffect: colors.drawEffect(scale),
      halves: [0, 1].map(() =>
        Array.from({ length: columnCount }, () => ({
          height: random(0.35, 1),
          phase: random(0, Math.PI * 2),
          fall: random(CURTAIN_FALL[0], CURTAIN_FALL[1] - CURTAIN_FALL_TIME)
        }))
      )
    }
  })
  type Unit = (typeof units)[number]

  const shardCount = Math.round(SHARD_COUNT * scale)
  const shards = Array.from({ length: shardCount }, (_, index) => ({
    start: (index % 3) * 28,
    angle: ((index + random(-0.25, 0.25)) / shardCount) * Math.PI * 2,
    length: random(20, 30)
  }))

  function drawGathering(
    graphics: GameObjects.Graphics,
    unit: Unit,
    anchors: Anchors,
    elapsed: number
  ) {
    const { x, center } = anchors
    const { glow, mid, core } = unit.colors
    const progress = clamp01(elapsed / PULSE)
    const radius =
      scale *
      Linear(BUBBLE_RADIUS[0], BUBBLE_RADIUS[1], Quadratic.InOut(progress))
    fillPixelRing(graphics, x, center, radius, radius, radius, glow, 0.18)
    fillPixelRing(graphics, x, center, radius, radius, 4, glow)
    fillPixelRing(graphics, x, center, radius - 2, radius - 2, 2, core)

    for (const shard of shards) {
      const age = (elapsed - shard.start) / SHARD_LIFETIME
      if (age <= 0 || age >= 1) continue
      const head = scale * Linear(62, 20, Quadratic.In(age))
      const tail = head + shard.length * clamp01(age * 3)
      const cos = Math.cos(shard.angle)
      const sin = Math.sin(shard.angle)
      for (const [half, color] of [
        [4, glow],
        [2, core]
      ]) {
        graphics.fillStyle(color, 1)
        graphics.fillTriangle(
          x + cos * head,
          center + sin * head,
          x + cos * tail - sin * half,
          center + sin * tail + cos * half,
          x + cos * tail + sin * half,
          center + sin * tail - cos * half
        )
      }
    }
  }

  /** Jagged energy columns standing on one half of the ground ellipse. */
  function drawCurtain(
    graphics: GameObjects.Graphics,
    unit: Unit,
    anchors: Anchors,
    age: number,
    half: number
  ) {
    const columns = unit.halves[half]
    const side = half === 0 ? -1 : 1
    const tall = unit.height * unit.curtain * CURTAIN_HEIGHTS[half]
    const grow = Cubic.Out(clamp01(age / CURTAIN_GROW))
    for (let index = 0; index < columnCount; index++) {
      const u = ((index + 0.5) / columnCount) * 2 - 1
      const { height: share, phase, fall: start } = columns[index]
      const wave = share + 0.18 * Math.sin(phase + age / 40)
      const fall = Quadratic.In(clamp01((age - start) / CURTAIN_FALL_TIME))
      // Lower at both sides, or the curtain reads as a box.
      const edge = 0.45 + 0.55 * Math.sqrt(1 - u * u)
      const height = tall * wave * edge * grow * (1 - fall)
      if (height < 3) continue
      const left = snap(anchors.x) - curtainRadius + index * COLUMN_WIDTH
      const bottom = snap(
        anchors.y +
          side *
            Math.sqrt(1 - u * u) *
            curtainRadius *
            GROUND_EFFECT_HEIGHT_RATIO
      )
      const { glow, mid, core } = unit.colors
      // Bottom and top of each band, as shares of the column.
      for (const [from, to, color, alpha] of [
        [0.75, 1, glow, 0.5],
        [0.4, 0.75, glow, 0.8],
        [0.12, 0.4, mid, 0.8],
        [0, 0.12, core, 0.9]
      ]) {
        const top = snap(height * to)
        const base = snap(height * from)
        if (top <= base) continue
        graphics.fillStyle(color, alpha)
        graphics.fillRect(left, bottom - top, COLUMN_WIDTH, top - base)
      }
    }
  }

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    companions: units.map(({ tint }) => tint),
    onUpdate: (elapsed) => {
      for (const unit of units) {
        const anchors = getPokemonAnchors(unit.pokemon, unit.fallback)
        if (unit.isCaster && elapsed < PULSE)
          drawGathering(front, unit, anchors, elapsed)

        const age = elapsed - unit.pulse
        if (age <= 0) continue
        syncPokemonTintOverlay(
          unit.tint,
          unit.pokemon?.sprite,
          TINT.alpha *
            clamp01(age / TINT.peak) *
            (1 - clamp01((age - TINT.peak) / (TINT.end - TINT.peak)))
        )

        const ring = clamp01(age / RING_LIFETIME)
        const radius =
          scale * Linear(RING_RADIUS[0], RING_RADIUS[1], Cubic.Out(ring))
        for (const [offset, thickness, color] of [
          [0, 7, unit.colors.glow],
          [-2, 3, unit.colors.core]
        ]) {
          if (ring >= 1) break
          fillPixelRing(
            ground,
            anchors.x,
            anchors.y,
            radius + offset,
            (radius + offset) * GROUND_EFFECT_HEIGHT_RATIO,
            Math.max(2, thickness * (1 - ring)),
            color
          )
        }

        drawCurtain(back, unit, anchors, age, 0)
        drawCurtain(front, unit, anchors, age, 1)
        unit.drawEffect({ back, front }, anchors, unit.height, age)
      }
    }
  })
}
