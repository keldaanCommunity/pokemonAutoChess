import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  getQuadraticBezierPoint,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; the stat gains are applied at the cast.
const DURATION = 900
const BURST = 300
const BURST_LIFETIME = 210
// One turn of the caster's Swing pirouette, always clockwise on screen.
const SPIN_PERIOD = 444
const SPIN_SPEED = (Math.PI * 2) / SPIN_PERIOD
// The pirouette circles about 24 px ahead of the cell: the effect trails the
// shadow with this time constant, so it surrounds the loop, then catches up
// for the burst to open under the dancer landing back on its cell.
const FOLLOW_SMOOTHING = 130
const BURST_FOLLOW_SMOOTHING = 35

// Size of the whole effect by caster stars; the last one covers higher stars,
// so the rings never reach far enough past the cell to suggest an area.
const SCALE_BY_STARS = [0.7, 1]

const POLLEN_COUNT = 22
const POLLEN_LAST_START = 220
const DUST_COUNT = 5
const DUST_LIFETIME = 380
const RIBBON_SEGMENTS = 30
const RIBBON_DROP = [240, 320]
const RIBBON_END = 700
const RIBBON_MIN_WIDTH = 2
const BURST_RADIUS = 52
const BLADE_SEGMENTS = 10
const BLADE_GROW = 130
const BLADE_LIFT = [90, 290]
const BLADE_ANGLES = [-54, -36, -18, 14, 34, 52]
// The steeper blades rise behind the dancer to keep it readable.
const BLADE_FRONT_ANGLE = 30
const BLADE_WIDTH = 7
const FLAKE_COUNT = 9
const FLAKE_LIFETIME = 340
const STAR_LIFETIME = 240
const TINT = { start: 270, peak: 330, end: 600, alpha: 0.62 }

const WHITE = 0xffffff
const POLLEN_COLORS = [0xffe838, 0x9be84a, 0xffe838, 0xfffbd8, 0x6fd548]
const POLLEN_OUTLINE = 0x55601a
const DUST = 0xe9ff8c
const GOLD_EDGE = 0xc97f08
const GOLD = 0xffc926
const GOLD_LIGHT = 0xfff7a8
const LEMON = 0xffee3a
const LEMON_CORE = 0xfffdd6
const GREEN = 0x58d63c
const GREEN_LIGHT = 0xdcffb4
const FLAKE_COLORS = [0xff9320, 0xffc23a, 0xff7418]
const FLAKE_OUTLINE = 0x8f4206
const BODY_GOLD = 0xffe95c

type Point = { x: number; y: number }
type Curve = { start: Point; control: Point; end: Point }

const random = Phaser.Math.FloatBetween
const { Cubic, Quadratic } = Phaser.Math.Easing
const snap = (value: number) => Math.round(value / 2) * 2

const RIBBONS = [
  // Upper ribbon, becoming the wide outer ring.
  { start: 30, angle: -2.2, height: 0.7, tilt: -7, radius: 40, ring: 57 },
  { start: 90, angle: 0.9, height: 0.28, tilt: 6, radius: 45, ring: 43 },
  // Opens with the burst only.
  { start: BURST, angle: 2.6, height: 0, tilt: 0, radius: 20, ring: 30 }
]
// Offsets from the center: dx in px, height as a fraction of the body's.
const STARS = [
  { start: 350, dx: -42, height: 0.95, size: 11 },
  { start: 440, dx: 40, height: 1.25, size: 13 },
  { start: 540, dx: -30, height: 1.45, size: 10 },
  { start: 630, dx: 46, height: 0.6, size: 11 }
]

/** An outlined pixel speck on a 2 px grid. */
function drawSpeck(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  color: number,
  outline: number,
  alpha: number
) {
  const left = snap(x - width / 2)
  const top = snap(y - height / 2)
  graphics.fillStyle(outline, alpha * alpha * 0.75)
  graphics.fillRect(left - 2, top, width + 4, height)
  graphics.fillRect(left, top - 2, width, height + 4)
  graphics.fillStyle(color, alpha)
  graphics.fillRect(left, top, width, height)
  graphics.fillStyle(WHITE, alpha * 0.8)
  graphics.fillRect(left, top, 2, 2)
}

/**
 * Fills an elliptical band of ground perspective from `start` to `end` rad.
 * `halfWidthAt` gives its half width along the band (0 at `start`, 1 at `end`)
 * and `layerAt` the layer of each piece from the sine of its angle.
 */
function fillBand(
  layerAt: (sine: number) => GameObjects.Graphics,
  center: Point,
  radius: number,
  tilt: number,
  start: number,
  end: number,
  color: number,
  halfWidthAt: (u: number) => number
) {
  const edge = (u: number, side: number) => {
    const angle = start + (end - start) * u
    const offset = side * halfWidthAt(u)
    return {
      x: center.x + Math.cos(angle) * (radius + offset),
      y:
        center.y +
        Math.cos(angle) * tilt +
        Math.sin(angle) * (radius * GROUND_EFFECT_HEIGHT_RATIO + offset * 0.7)
    }
  }
  for (let index = 0; index < RIBBON_SEGMENTS; index++) {
    const from = index / RIBBON_SEGMENTS
    const to = (index + 1) / RIBBON_SEGMENTS
    const a = edge(from, 1)
    const b = edge(to, 1)
    const c = edge(to, -1)
    const d = edge(from, -1)
    // Sub-pixel tails would break up into dashes.
    if (Math.max(halfWidthAt(from), halfWidthAt(to)) < 0.8) continue
    const layer = layerAt(Math.sin(start + ((end - start) * (from + to)) / 2))
    layer.fillStyle(color, 1)
    layer.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y)
    layer.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y)
  }
}

/** Fills the part of a curved blade between `tail` and `head`, thin at both ends. */
function fillBlade(
  graphics: GameObjects.Graphics,
  curve: Curve,
  tail: number,
  head: number,
  width: number,
  color: number
) {
  const points = Array.from({ length: BLADE_SEGMENTS + 1 }, (_, index) =>
    getQuadraticBezierPoint(
      curve,
      tail + ((head - tail) * index) / BLADE_SEGMENTS
    )
  )
  const left: Phaser.Math.Vector2[] = []
  const right: Phaser.Math.Vector2[] = []
  points.forEach((point, index) => {
    const u = index / BLADE_SEGMENTS
    const prev = points[Math.max(0, index - 1)]
    const next = points[Math.min(BLADE_SEGMENTS, index + 1)]
    const length = Math.hypot(next.x - prev.x, next.y - prev.y) || 1
    const half = (width / 2) * Math.sin(Math.PI * u ** 0.7)
    const nx = (-(next.y - prev.y) / length) * half
    const ny = ((next.x - prev.x) / length) * half
    left.push(new Phaser.Math.Vector2(point.x + nx, point.y + ny))
    right.push(new Phaser.Math.Vector2(point.x - nx, point.y - ny))
  })
  graphics.fillStyle(color, 1)
  graphics.fillPoints([...left, ...right.reverse()], true)
}

/** Pollen whirls up with the dancer, then a golden burst scatters scales. */
export const quiverDanceAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  flip,
  delay
}) => {
  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const fallback = { x: cellX, y: cellY }
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const tint = addPokemonTintOverlay(scene, caster, BODY_GOLD)
  const stars = caster?.pokemon?.stars ?? SCALE_BY_STARS.length
  const scale = SCALE_BY_STARS[stars - 1] ?? 1
  // Specks keep their readable pixel size: a smaller effect has fewer of them.
  const pollenCount = Math.round(POLLEN_COUNT * scale)
  const flakeCount = Math.round(FLAKE_COUNT * scale)

  const pollen = Array.from({ length: pollenCount }, (_, index) => ({
    start: (index / pollenCount) * POLLEN_LAST_START,
    lifetime: random(320, 440),
    angle: index * 2.4,
    speed: SPIN_SPEED * random(0.75, 1),
    radius: random(26, 36) * scale,
    spread: random(12, 24) * scale,
    rise: random(0.7, 1.6),
    long: index % 3 !== 0,
    color: POLLEN_COLORS[index % POLLEN_COLORS.length]
  }))
  const dust = Array.from({ length: DUST_COUNT }, (_, index) => ({
    start: index * 45,
    angle: (index / DUST_COUNT) * Math.PI * 2,
    phase: random(0, Math.PI * 2)
  }))
  const blades = BLADE_ANGLES.map((degrees, index) => {
    const angle = Phaser.Math.DegToRad(degrees + random(-5, 5))
    const length = random(64, 82) * scale
    const dx = Math.sin(angle)
    const dy = -Math.cos(angle)
    const front = Math.abs(degrees) > BLADE_FRONT_ANGLE
    const base = { x: dx * 28 * scale, y: (front ? 10 : -8) * scale }
    return {
      delay: BURST + 10 + ((index * 5) % BLADE_ANGLES.length) * 14,
      front,
      green: index % 2 === 0,
      // Leaves the ground upright, then bends outward like a blade of grass.
      start: base,
      control: {
        x: base.x + dx * length * 0.2,
        y: base.y + dy * length * 0.75
      },
      end: { x: base.x + dx * length, y: base.y + dy * length }
    }
  })
  const flakes = Array.from({ length: flakeCount }, (_, index) => ({
    start: 380 + index * 20,
    dx: (index % 2 === 0 ? -1 : 1) * random(12, 44) * scale,
    bottom: random(6, 26) * scale,
    rise: random(34, 56) * scale,
    phase: random(0, Math.PI * 2),
    front: index % 3 !== 0,
    color: FLAKE_COLORS[index % FLAKE_COLORS.length]
  }))

  const rest = getPokemonAnchors(caster, fallback)
  // Height the effect climbs along the body.
  const height = Phaser.Math.Clamp(rest.y - rest.top, 44, 80) * scale
  const center = { x: rest.x, y: rest.y }
  let lastElapsed = 0

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    companions: [tint],
    onUpdate: (elapsed) => {
      const shadow = getPokemonAnchors(caster, fallback)
      const smoothing =
        elapsed < BURST ? FOLLOW_SMOOTHING * scale : BURST_FOLLOW_SMOOTHING
      const follow =
        1 - Math.exp(-Math.max(0, elapsed - lastElapsed) / smoothing)
      center.x += (shadow.x - center.x) * follow
      center.y += (shadow.y - center.y) * follow
      lastElapsed = elapsed

      syncPokemonTintOverlay(
        tint,
        caster?.sprite,
        TINT.alpha *
          clamp01((elapsed - TINT.start) / (TINT.peak - TINT.start)) *
          (1 - clamp01((elapsed - TINT.peak) / (TINT.end - TINT.peak)))
      )

      for (const puff of dust) {
        const progress = (elapsed - puff.start) / DUST_LIFETIME
        if (progress <= 0 || progress >= 1) continue
        const angle = puff.angle + elapsed * SPIN_SPEED * 0.6
        const radius = (26 + 18 * progress) * scale
        // Shrinks away instead of fading, which turns khaki on grey ground.
        const size = scale * Math.sin(Math.PI * progress ** 0.6)
        drawSmokeCloud(
          back,
          center.x + Math.cos(angle) * radius,
          center.y +
            Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO -
            (8 + 16 * progress) * scale,
          13 * size,
          9 * size,
          DUST,
          0.85,
          puff.phase + elapsed / 160
        )
      }

      const burst = (elapsed - BURST) / BURST_LIFETIME
      if (burst > 0 && burst < 1) {
        const outer = BURST_RADIUS * scale * Cubic.Out(clamp01(burst * 2.6))
        // The disc opens from its center instead of fading to a stain.
        const hole = clamp01((burst - 0.15) / 0.85)
        for (const [share, color] of [
          [1, LEMON],
          [0.72, LEMON_CORE]
        ]) {
          const edge = outer * share
          const inner = Math.min(edge, outer * hole)
          fillBand(
            () => ground,
            center,
            (edge + inner) / 2,
            0,
            0,
            Math.PI * 2,
            color,
            () => (edge - inner) / 2
          )
        }
      }

      for (const ribbon of RIBBONS) {
        const age = elapsed - ribbon.start
        if (age <= 0 || elapsed >= RIBBON_END) continue
        const drop = Quadratic.In(
          clamp01(
            (elapsed - RIBBON_DROP[0]) / (RIBBON_DROP[1] - RIBBON_DROP[0])
          )
        )
        const open = Cubic.Out(clamp01((elapsed - BURST) / 220))
        const thin = clamp01((elapsed - 420) / (RIBBON_END - 420))
        const head =
          ribbon.angle +
          SPIN_SPEED *
            (Math.min(elapsed, BURST) + 0.55 * Math.max(0, elapsed - BURST))
        const span = Math.PI * (1.25 * clamp01(age / 180) + 0.35 * open)
        const width = (8 + 2 * open) * scale * clamp01(age / 100) * (1 - thin)
        if (elapsed > BURST && width < RIBBON_MIN_WIDTH) continue
        const lift = ribbon.height * height * (1 - drop)
        const layerAt = (sine: number) =>
          lift < 6 ? ground : sine < 0 ? back : front
        for (const [extra, share, color] of [
          [3, 1, GOLD_EDGE],
          [0, 1, GOLD],
          [0, 0.45, GOLD_LIGHT]
        ]) {
          fillBand(
            layerAt,
            { x: center.x, y: center.y - lift },
            Phaser.Math.Linear(ribbon.radius, ribbon.ring, open) * scale,
            ribbon.tilt * scale * (1 - drop),
            head - span,
            head,
            color,
            // Long thin tail, widest just behind a short pointed head.
            (u) =>
              ((width * share + extra * (1 - thin)) / 2) *
              Math.min(u ** 0.8, (1 - u) * 9)
          )
        }
      }

      for (const grain of pollen) {
        const progress = (elapsed - grain.start) / grain.lifetime
        if (progress <= 0 || progress >= 1) continue
        const angle = grain.angle + elapsed * grain.speed
        const radius = grain.radius + grain.spread * Cubic.Out(progress)
        const sine = Math.sin(angle)
        drawSpeck(
          sine < 0 ? back : front,
          center.x + Math.cos(angle) * radius,
          center.y +
            sine * radius * GROUND_EFFECT_HEIGHT_RATIO -
            grain.rise * height * progress,
          grain.long ? 6 : 4,
          4,
          grain.color,
          POLLEN_OUTLINE,
          clamp01(progress * 8) * clamp01((1 - progress) * 4)
        )
      }

      for (const blade of blades) {
        const age = elapsed - blade.delay
        const head = Quadratic.Out(clamp01(age / BLADE_GROW))
        const tail = Quadratic.In(
          clamp01((age - BLADE_LIFT[0]) / (BLADE_LIFT[1] - BLADE_LIFT[0]))
        )
        if (age <= 0 || tail >= head) continue
        const place = (point: Point) => ({
          x: center.x + point.x,
          y: center.y + point.y
        })
        const curve = {
          start: place(blade.start),
          control: place(blade.control),
          end: place(blade.end)
        }
        const width = BLADE_WIDTH * scale * (1 - 0.5 * tail)
        const layer = blade.front ? front : back
        fillBlade(layer, curve, tail, head, width, blade.green ? GREEN : GOLD)
        fillBlade(
          layer,
          curve,
          tail,
          head,
          width * 0.5,
          blade.green ? GREEN_LIGHT : GOLD_LIGHT
        )
      }

      for (const flake of flakes) {
        const progress = (elapsed - flake.start) / FLAKE_LIFETIME
        if (progress <= 0 || progress >= 1) continue
        // Turning over while it floats up, so its width oscillates.
        const face = Math.abs(Math.cos(flake.phase + elapsed / 60))
        drawSpeck(
          flake.front ? front : back,
          center.x + flake.dx + Math.sin(flake.phase + elapsed / 90) * 5,
          center.y - flake.bottom - flake.rise * Quadratic.Out(progress),
          2 + 2 * Math.round(face * 2),
          6,
          flake.color,
          FLAKE_OUTLINE,
          clamp01(progress * 6) * clamp01((1 - progress) * 3)
        )
      }

      for (const star of STARS) {
        const progress = (elapsed - star.start) / STAR_LIFETIME
        if (progress <= 0 || progress >= 1) continue
        const size = star.size * scale * Math.sin(Math.PI * progress) ** 0.6
        const x = center.x + star.dx * scale
        const y = center.y - star.height * height - 6 * progress
        drawFourPointStar(front, x, y, size + 3 * scale, GOLD, 1)
        drawFourPointStar(front, x, y, size, WHITE, 1)
      }
    }
  })
}
