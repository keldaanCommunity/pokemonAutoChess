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
  getImpactCells,
  getOrientationLineEnd,
  getPokemonAnchors,
  isBoardCell,
  isBoardCellObject,
  syncPokemonTintOverlay
} from "./helpers"

// Whole-animation speed-up applied to the clock; the constants below are
// in unscaled ms.
const ANIMATION_SPEED = 1.5
// Timeline in ms from the cast; damage (3 hits per victim) is applied at the cast.
const CASTER_SLASH_START = 20
const CASTER_SLASH_SWEEP = 100
const CASTER_SLASH_END = 220
const CASTER_SLASH_RADIUS = 24
const CASTER_SLASH_SPAN = 2.2
const CASTER_SLASH_FORWARD = 6
const BLADES = 3
const LAUNCH_START = 130
const BLADE_STAGGER = 60
const LAUNCH_OFFSET = 14
const SPEED = CELL_WIDTH / 160
const BLADE_APPEAR = 40
// Each blade flies in its own 3D plane: a roll around its flight axis taken
// from distinct planes (upright, slanted, almost flat), a small yaw, and a
// fast spin around the flight axis. Depth projects onto the screen like the ground.
const BLADE_ROLLS = [0.1, 0.65, 1.15]
const BLADE_ROLL_JITTER = 0.12
const BLADE_ROLL_SPIN = 0.004
const BLADE_YAW = 0.4
const BLADE_MIN_CHORD = 0.45
const OVERSHOOT = CELL_WIDTH * 0.4
const BLADE_RADIUS = 20
const BLADE_SPAN = 2.4
const BLADE_THICKNESS = 0.5
const STREAK_COPIES = 2
const STREAK_GAP = 5
const CUT_SWEEP = 50
const CUT_END = 200
const CUT_RADIUS = 44
const CUT_SPAN = 1.15
const BURST_GROW = 40
const BURST_END = 140
const BURST_POINTS = 8
const TINT_PEAK = 60
const TINT_END = 280
const TINT_ALPHA = 0.5
// The swirl starts once the third cut has crossed the body.
const SWIRL_DELAY = 40
const SWIRL_DURATION = 360
const SWIRL_RADIUS = 28
const SWIRL_TAIL = 3.6
const SWIRL_SEGMENTS = 18
const MOTES = 4

const VIOLET = 0x5b2bc4
const MAGENTA = 0xd63ad8
const PINK = 0xff8ae8
const WHITE = 0xffffff

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/** Screen axes of a blade: its bulge (forward) and chord, both projected. */
type BladeBasis = { fx: number; fy: number; cx: number; cy: number }

/**
 * Projects a blade turned in 3D onto the screen. `angle` is the flight
 * direction on screen, `roll` turns the blade around it and `yaw` tips the
 * bulge out of the screen. Depth (toward the viewer) is drawn downward at the
 * ground ratio, so a blade rolled flat reads like a ground ellipse.
 */
function getBladeBasis(angle: number, roll: number, yaw: number): BladeBasis {
  const f = { x: Math.cos(angle), y: Math.sin(angle), z: 0 }
  const n = { x: -f.y, y: f.x, z: 0 }
  const c = {
    x: n.x * Math.cos(roll),
    y: n.y * Math.cos(roll),
    z: Math.sin(roll)
  }
  // Blade normal (f × c), toward which the yaw tips the bulge.
  const w = { x: f.y * c.z, y: -f.x * c.z, z: f.x * c.y - f.y * c.x }
  const u = {
    x: f.x * Math.cos(yaw) + w.x * Math.sin(yaw),
    y: f.y * Math.cos(yaw) + w.y * Math.sin(yaw),
    z: f.z * Math.cos(yaw) + w.z * Math.sin(yaw)
  }
  const project = (v: { x: number; y: number; z: number }) => ({
    x: v.x,
    y: v.y + v.z * GROUND_EFFECT_HEIGHT_RATIO
  })
  const forward = project(u)
  let chord = project(c)
  // Never edge-on: keep a readable sliver of crescent.
  const chordLength = Math.hypot(chord.x, chord.y)
  if (chordLength < BLADE_MIN_CHORD) {
    const fallback = chordLength > 0.01 ? chord : n
    const length = Math.hypot(fallback.x, fallback.y)
    chord = {
      x: (fallback.x / length) * BLADE_MIN_CHORD,
      y: (fallback.y / length) * BLADE_MIN_CHORD
    }
  }
  return { fx: forward.x, fy: forward.y, cx: chord.x, cy: chord.y }
}

/**
 * Tapered band along a circular arc of `radius` around (cx, cy), from
 * `start` over `span` radians, drawn up to `sweep` (0–1) of its length.
 * The band is widest at its middle and sharp at both tips.
 */
function drawArcBand(
  graphics: GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  start: number,
  span: number,
  sweep: number,
  halfWidth: number,
  color: number,
  alpha: number
) {
  if (sweep <= 0 || halfWidth <= 0 || alpha <= 0) return
  const steps = 14
  const drawn = Math.max(1, Math.ceil(steps * sweep))
  const outer: Phaser.Math.Vector2[] = []
  const inner: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= drawn; i++) {
    const u = Math.min(i / steps, sweep)
    const a = start + u * span
    const w = Math.sin(Math.PI * u) * halfWidth
    outer.push(
      new Phaser.Math.Vector2(
        cx + Math.cos(a) * (radius + w),
        cy + Math.sin(a) * (radius + w)
      )
    )
    inner.push(
      new Phaser.Math.Vector2(
        cx + Math.cos(a) * (radius - w * 0.5),
        cy + Math.sin(a) * (radius - w * 0.5)
      )
    )
  }
  graphics.fillStyle(color, alpha)
  graphics.fillPoints([...outer, ...inner.reverse()], true)
}

/**
 * Psychic crescent blade: convex edge along the basis' forward axis, chord
 * along its chord axis, a magenta body lit by a white leading edge.
 */
function drawBlade(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  basis: BladeBasis,
  scale: number,
  alpha: number,
  ghost: boolean
) {
  const radius = BLADE_RADIUS * scale
  // Centered on the body's middle rather than on the circle's center.
  const shift = radius * 0.8
  const point = (r: number, a: number) => {
    const lx = Math.cos(a) * r - shift
    const ly = Math.sin(a) * r
    return new Phaser.Math.Vector2(
      x + basis.fx * lx + basis.cx * ly,
      y + basis.fy * lx + basis.cy * ly
    )
  }
  const steps = 12
  const outer: Phaser.Math.Vector2[] = []
  const inner: Phaser.Math.Vector2[] = []
  const middle: Phaser.Math.Vector2[] = []
  const edge: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const a = (u - 0.5) * BLADE_SPAN
    const thickness = Math.sin(Math.PI * u) ** 0.8 * radius * BLADE_THICKNESS
    outer.push(point(radius, a))
    inner.push(point(radius - thickness, a))
    middle.push(point(radius - thickness * 0.55, a))
    edge.push(point(radius - thickness * 0.25, a))
  }
  if (ghost) {
    graphics.fillStyle(PINK, alpha)
    graphics.fillPoints([...outer, ...inner.reverse()], true)
    return
  }
  graphics.fillStyle(VIOLET, alpha)
  graphics.fillPoints([...outer, ...inner.slice().reverse()], true)
  graphics.fillStyle(MAGENTA, alpha)
  graphics.fillPoints(
    [
      ...outer,
      ...inner.map((p, i) => p.clone().lerp(outer[i], 0.18)).reverse()
    ],
    true
  )
  graphics.fillStyle(PINK, alpha)
  graphics.fillPoints([...outer, ...middle.reverse()], true)
  graphics.fillStyle(WHITE, alpha)
  graphics.fillPoints([...outer, ...edge.reverse()], true)
}

/** Forward-stretched psychic starburst: pink star over a white core. */
function drawStarburst(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  size: number,
  spin: number,
  alpha: number
) {
  const star = (outerRadius: number, innerRadius: number, color: number) => {
    const points: Phaser.Math.Vector2[] = []
    for (let i = 0; i < BURST_POINTS * 2; i++) {
      const a = spin + (i / (BURST_POINTS * 2)) * Math.PI * 2
      const relative = a - angle
      // Longer ahead along the travel direction, shorter behind.
      const stretch = 1 + 0.4 * Math.cos(relative)
      const r = (i % 2 === 0 ? outerRadius * stretch : innerRadius) * size
      points.push(
        new Phaser.Math.Vector2(x + Math.cos(a) * r, y + Math.sin(a) * r)
      )
    }
    graphics.fillStyle(color, alpha)
    graphics.fillPoints(points, true)
  }
  star(24, 9, MAGENTA)
  star(18, 7, PINK)
  star(10, 4, WHITE)
}

export const psychoCutAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  data,
  delay = 0
}) => {
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const caster = getPokemonAnchors(casterSprite, {
    x: casterCell[0],
    y: casterCell[1]
  })
  // Body height above the cell, applied along the whole line.
  const lift = casterCell[1] - caster.center

  // A replay without payload (Magic Bounce) hits the aimed cell only.
  const hasTarget = isBoardCell(targetX, targetY)
  const victims = Array.isArray(data?.targets)
    ? getImpactCells(data)
    : hasTarget
      ? [{ x: targetX, y: targetY }]
      : []
  const endCell = isBoardCellObject(data?.end)
    ? data.end
    : !hasTarget
      ? undefined
      : Array.isArray(data?.targets)
        ? getOrientationLineEnd(positionX, positionY, targetX, targetY)
        : { x: targetX, y: targetY }

  const body = { x: caster.x, y: caster.center }
  const endWorld = endCell
    ? transformEntityCoordinates(endCell.x, endCell.y, flip)
    : undefined
  const dx = endWorld ? endWorld[0] - body.x : 0
  const dy = endWorld ? endWorld[1] - lift - body.y : 0
  const length = Math.hypot(dx, dy)
  const hasPath =
    !!endCell &&
    (endCell.x !== positionX || endCell.y !== positionY) &&
    length > 1
  const aim = hasPath ? Math.atan2(dy, dx) : flip ? Math.PI / 2 : -Math.PI / 2
  const dir = { x: Math.cos(aim), y: Math.sin(aim) }
  const start = {
    x: body.x + dir.x * LAUNCH_OFFSET,
    y: body.y + dir.y * LAUNCH_OFFSET
  }
  const travel = hasPath ? Math.max(0, length - LAUNCH_OFFSET) + OVERSHOOT : 0
  const rolls = Phaser.Utils.Array.Shuffle([...BLADE_ROLLS])
  const blades = Array.from({ length: BLADES }, (_, blade) => ({
    launch: LAUNCH_START + blade * BLADE_STAGGER,
    roll:
      (Math.random() < 0.5 ? 1 : -1) *
      (rolls[blade % rolls.length] +
        random(-BLADE_ROLL_JITTER, BLADE_ROLL_JITTER)),
    rollSpin:
      (Math.random() < 0.5 ? 1 : -1) *
      random(BLADE_ROLL_SPIN * 0.6, BLADE_ROLL_SPIN),
    yaw: random(-BLADE_YAW, BLADE_YAW)
  }))
  const launchOf = (blade: number) => blades[blade].launch

  const contacts = hasPath
    ? victims.map((cell) => {
        const world = transformEntityCoordinates(cell.x, cell.y, flip)
        const distance = Math.max(
          0,
          (world[0] - start.x) * dir.x + (world[1] - lift - start.y) * dir.y
        )
        const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
        const swirlStart = Math.random() * Math.PI * 2
        return {
          at: Array.from(
            { length: BLADES },
            (_, blade) => launchOf(blade) + distance / SPEED
          ),
          sprite,
          fallback: { x: world[0], y: world[1] },
          overlay: addPokemonTintOverlay(scene, sprite, MAGENTA),
          burstSpin: random(0, Math.PI / BURST_POINTS),
          swirlStart,
          // Clockwise or counter-clockwise, once around the body.
          swirlTurn: Math.random() < 0.5 ? 1 : -1,
          motes: Array.from({ length: MOTES }, (_, index) => ({
            angle:
              swirlStart + (index / MOTES) * Math.PI * 2 + random(-0.4, 0.4),
            reach: random(8, 16),
            rise: random(10, 18),
            size: 6
          }))
        }
      })
    : []

  const lastBladeEnd = hasPath ? launchOf(BLADES - 1) + travel / SPEED : 0
  const lastSwirlEnd = contacts.reduce(
    (last, c) =>
      Math.max(last, c.at[BLADES - 1] + SWIRL_DELAY + SWIRL_DURATION),
    0
  )
  const duration = Math.max(CASTER_SLASH_END, lastBladeEnd, lastSwirlEnd) + 20

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: duration / ANIMATION_SPEED,
    delay,
    companions: contacts.map((contact) => contact.overlay),
    onUpdate: (realElapsed) => {
      const elapsed = realElapsed * ANIMATION_SPEED
      drawCasterSlash(elapsed)
      if (hasPath) drawBlades(elapsed)
      for (const contact of contacts) drawContact(elapsed, contact)
    }
  })

  // The arm swing: an arc sweeping across the aim just in front of the body.
  const drawCasterSlash = (elapsed: number) => {
    const local = elapsed - CASTER_SLASH_START
    if (local < 0 || local > CASTER_SLASH_END - CASTER_SLASH_START) return
    const sweep = clamp01(local / CASTER_SLASH_SWEEP)
    const thin =
      1 -
      clamp01(
        (local - CASTER_SLASH_SWEEP) /
          (CASTER_SLASH_END - CASTER_SLASH_START - CASTER_SLASH_SWEEP)
      )
    const cx = body.x + dir.x * (CASTER_SLASH_FORWARD - CASTER_SLASH_RADIUS)
    const cy = body.y + dir.y * (CASTER_SLASH_FORWARD - CASTER_SLASH_RADIUS)
    const from = aim - CASTER_SLASH_SPAN / 2
    drawArcBand(
      front,
      cx,
      cy,
      CASTER_SLASH_RADIUS,
      from,
      CASTER_SLASH_SPAN,
      sweep,
      8 * thin,
      MAGENTA,
      0.9
    )
    drawArcBand(
      front,
      cx,
      cy,
      CASTER_SLASH_RADIUS,
      from,
      CASTER_SLASH_SPAN,
      sweep,
      5 * thin,
      PINK,
      1
    )
    drawArcBand(
      front,
      cx,
      cy,
      CASTER_SLASH_RADIUS + 1,
      from,
      CASTER_SLASH_SPAN,
      sweep,
      2.5 * thin,
      WHITE,
      1
    )
  }

  const drawBlades = (elapsed: number) => {
    for (let blade = 0; blade < BLADES; blade++) {
      const flying = elapsed - launchOf(blade)
      if (flying < 0) continue
      const distance = flying * SPEED
      if (distance > travel) continue
      const alpha =
        clamp01(flying / BLADE_APPEAR) *
        clamp01((travel - distance) / OVERSHOOT)
      if (alpha <= 0) continue
      const variant = blades[blade]
      const scale = 0.75 + 0.25 * clamp01(flying / BLADE_APPEAR)
      const basis = getBladeBasis(
        aim,
        variant.roll + variant.rollSpin * flying,
        variant.yaw
      )
      const at = (along: number) => ({
        x: start.x + dir.x * along,
        y: start.y + dir.y * along
      })
      // Pink afterimages trailing the blade, never longer than its path.
      for (let copy = STREAK_COPIES; copy >= 1; copy--) {
        const behind = Math.min(copy * STREAK_GAP, distance)
        if (behind <= 0) continue
        const ghost = at(distance - behind)
        drawBlade(
          front,
          ghost.x,
          ghost.y,
          basis,
          scale * (1 - copy * 0.06),
          alpha * (0.4 - copy * 0.15),
          true
        )
      }
      const position = at(distance)
      drawBlade(front, position.x, position.y, basis, scale, alpha, false)
    }
  }

  const drawContact = (elapsed: number, contact: (typeof contacts)[number]) => {
    const first = elapsed - contact.at[0]
    const anchors = getPokemonAnchors(contact.sprite, contact.fallback)
    const center: Point = { x: anchors.x, y: anchors.center }

    const tint =
      first < 0
        ? 0
        : first < TINT_PEAK
          ? first / TINT_PEAK
          : 1 - clamp01((first - TINT_PEAK) / (TINT_END - TINT_PEAK))
    syncPokemonTintOverlay(
      contact.overlay,
      contact.sprite?.sprite,
      tint * TINT_ALPHA
    )
    if (first < 0) return

    drawSwirl(elapsed - contact.at[BLADES - 1] - SWIRL_DELAY, contact, center)

    // First blade: a short starburst thrown forward.
    if (first < BURST_END) {
      const grow = clamp01(first / BURST_GROW)
      const shrink =
        1 - clamp01((first - BURST_GROW) / (BURST_END - BURST_GROW))
      drawStarburst(
        front,
        center.x,
        center.y,
        aim,
        (0.55 + 0.45 * grow) * shrink,
        contact.burstSpin + first * 0.002,
        1
      )
    }

    // One cut per blade, alternating its slant across the travel direction.
    for (let blade = 0; blade < BLADES; blade++) {
      const local = elapsed - contact.at[blade]
      if (local < 0 || local > CUT_END) continue
      const sweep = clamp01(local / CUT_SWEEP)
      const thin = 1 - clamp01((local - CUT_SWEEP) / (CUT_END - CUT_SWEEP))
      const slant = aim + Math.PI / 2 + (blade % 2 === 0 ? 0.55 : -0.55)
      // The arc's middle passes through the body center.
      const cutNormal = slant - Math.PI / 2
      const cx = center.x - Math.cos(cutNormal) * CUT_RADIUS
      const cy = center.y - Math.sin(cutNormal) * CUT_RADIUS
      const from = cutNormal - CUT_SPAN / 2
      drawArcBand(
        front,
        cx,
        cy,
        CUT_RADIUS,
        from,
        CUT_SPAN,
        sweep,
        6 * thin,
        MAGENTA,
        1
      )
      drawArcBand(
        front,
        cx,
        cy,
        CUT_RADIUS,
        from,
        CUT_SPAN,
        sweep,
        3 * thin,
        WHITE,
        1
      )
    }
  }

  // A violet comet ring turning once around the body, then thinning out.
  const drawSwirl = (
    local: number,
    contact: (typeof contacts)[number],
    center: Point
  ) => {
    if (local < 0 || local > SWIRL_DURATION) return
    const progress = local / SWIRL_DURATION
    const eased = 1 - (1 - progress) ** 2
    const head = contact.swirlStart + contact.swirlTurn * eased * Math.PI * 2
    const thin = 1 - clamp01((progress - 0.45) / 0.55)
    const tail = SWIRL_TAIL * clamp01(progress / 0.25)
    const rx = SWIRL_RADIUS
    const ry = SWIRL_RADIUS * GROUND_EFFECT_HEIGHT_RATIO
    const at = (a: number) => ({
      x: center.x + Math.cos(a) * rx,
      y: center.y + 4 + Math.sin(a) * ry
    })
    for (let i = 0; i < SWIRL_SEGMENTS; i++) {
      const u0 = i / SWIRL_SEGMENTS
      const u1 = (i + 1) / SWIRL_SEGMENTS
      const a0 = head - contact.swirlTurn * u0 * tail
      const a1 = head - contact.swirlTurn * u1 * tail
      const p0 = at(a0)
      const p1 = at(a1)
      // The upper half of the ellipse is behind the Pokemon.
      const layer = Math.sin((a0 + a1) / 2) < 0 ? back : front
      const taper = (1 - u0) * thin
      if (taper <= 0) continue
      layer.lineStyle(9 * taper, VIOLET, 1)
      layer.lineBetween(p0.x, p0.y, p1.x, p1.y)
      layer.lineStyle(4.5 * taper, MAGENTA, 1)
      layer.lineBetween(p0.x, p0.y, p1.x, p1.y)
      if (u0 < 0.3) {
        layer.lineStyle(2 * taper, PINK, 1)
        layer.lineBetween(p0.x, p0.y, p1.x, p1.y)
      }
    }

    // A few pink motes shed by the ring, drifting out and up.
    const moteAlpha = 1 - clamp01((progress - 0.5) / 0.5)
    if (moteAlpha <= 0) return
    for (const mote of contact.motes) {
      const p = at(mote.angle)
      const out = clamp01(progress / 0.8)
      front.fillStyle(PINK, moteAlpha)
      front.fillRect(
        Math.round(
          p.x + Math.cos(mote.angle) * mote.reach * out - mote.size / 2
        ),
        Math.round(p.y - mote.rise * out - mote.size / 2),
        mote.size,
        mote.size
      )
    }
  }
}
