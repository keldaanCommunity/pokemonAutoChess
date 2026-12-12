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
  getPokemonAnchors,
  isBoardCell,
  isBoardCellObject,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage is applied at the cast.
const ORBIT_LEAVES = 6
const STREAM_LEAVES = 8
const ORBIT_APPEAR = 50
const ORBIT_RADIUS = [18, 26]
const ORBIT_GROW = 180
const ORBIT_SPEED = 0.026
const LAUNCH_START = 150
const LAUNCH_STAGGER = 35
const SPEED = CELL_WIDTH / 70
const DEPARTURE_BLEND = 40
const OVERSHOOT = CELL_WIDTH * 0.5
const SPIN_TRAIL_SPAN = 1.5
const SPIN_TRAIL_STEPS = 6
const STREAM_DROP = 8
// Every leaf shares one orientation and turns slowly (about 1 turn per second).
const LEAF_SPIN = 0.006
const LEAF_TUMBLE = 0.016
const SLASH_SWEEP = 60
const SLASH_END = 220
const SLASH_STAGGER = 40
const SLASH_RADIUS = 30
const SLASH_SPAN = 1.55
const TINT_PEAK = 60
const TINT_END = 280
const TINT_ALPHA = 0.45
const SCATTER_LEAVES = 3
const SCATTER_END = 450
const CRESCENT_SPAN = 2.5
const CRESCENT_THICKNESS = 0.6
// Polar angle of a crescent tip around the leaf's drawn center.
const CRESCENT_TIP_ANGLE = 1.94

const OUTLINE = 0x22561a
const LEAF = 0x4f9a2f
const TINT = 0x5ac631
const LEAF_LIGHT = 0x8fd45a
const SLASH_EDGE = 0xfff6a0

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/**
 * Sickle-shaped leaf like the anime's Razor Leaf: a crescent between an outer
 * arc and an inner arc that meet at two sharp tips, lit along the outer edge.
 * `size` is the outer radius; `width` squashes it across its chord (tumble).
 */
function drawBladeLeaf(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  size: number,
  width: number,
  alpha: number
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  // Local frame: the crescent bulges toward +x, its chord lies along y.
  // Centered on the body's middle rather than on the circle's center.
  const shift = size * 0.72
  const point = (radius: number, a: number) => {
    const lx = (Math.cos(a) * radius - shift) * width
    const ly = Math.sin(a) * radius
    return new Phaser.Math.Vector2(
      x + cos * lx - sin * ly,
      y + sin * lx + cos * ly
    )
  }
  const steps = 10
  const outer: Phaser.Math.Vector2[] = []
  const inner: Phaser.Math.Vector2[] = []
  const light: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const a = (u - 0.5) * CRESCENT_SPAN
    const thickness = Math.sin(Math.PI * u) ** 0.85 * size * CRESCENT_THICKNESS
    outer.push(point(size, a))
    inner.push(point(size - thickness, a))
    light.push(point(size - thickness * 0.22, a))
  }
  const outline = [...outer, ...inner.slice().reverse()]
  graphics.fillStyle(LEAF, alpha)
  graphics.fillPoints(outline, true)
  graphics.fillStyle(LEAF_LIGHT, alpha)
  graphics.fillPoints([...outer, ...light.reverse()], true)
  graphics.lineStyle(1.5, OUTLINE, alpha)
  graphics.strokePoints(outline, true)
}

/** Tapered white-yellow crescent cut, swept from one tip to the other. */
function drawSlash(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  sweep: number,
  alpha: number
) {
  const steps = 12
  const drawn = Math.max(1, Math.ceil(steps * sweep))
  const band = (halfWidth: number, color: number, opacity: number) => {
    const outer: Phaser.Math.Vector2[] = []
    const inner: Phaser.Math.Vector2[] = []
    for (let i = 0; i <= drawn; i++) {
      const u = i / steps
      const a = angle - SLASH_SPAN / 2 + u * SLASH_SPAN
      const w = Math.sin(Math.PI * u) * halfWidth
      // Centered on the body: the arc's middle passes through (x, y).
      const cx = x - Math.cos(angle) * SLASH_RADIUS
      const cy = y - Math.sin(angle) * SLASH_RADIUS
      outer.push(
        new Phaser.Math.Vector2(
          cx + Math.cos(a) * (SLASH_RADIUS + w),
          cy + Math.sin(a) * (SLASH_RADIUS + w)
        )
      )
      inner.push(
        new Phaser.Math.Vector2(
          cx + Math.cos(a) * (SLASH_RADIUS - w * 0.4),
          cy + Math.sin(a) * (SLASH_RADIUS - w * 0.4)
        )
      )
    }
    graphics.fillStyle(color, opacity)
    graphics.fillPoints([...outer, ...inner.reverse()], true)
  }
  band(6.5, SLASH_EDGE, alpha)
  band(3, 0xffffff, alpha)
}

/**
 * Last board cell of the server's `effectInOrientation` line: one of 8
 * directions from the caster toward the target, up to the board edge. Used
 * when the payload has no `end` (sprite viewer presets).
 */
function getOrientationLineEnd(
  casterX: number,
  casterY: number,
  targetX: number,
  targetY: number
) {
  const stepX = Math.sign(targetX - casterX)
  const stepY = Math.sign(targetY - casterY)
  let end = { x: targetX, y: targetY }
  if (stepX === 0 && stepY === 0) return end
  for (
    let x = casterX + stepX, y = casterY + stepY;
    isBoardCell(x, y);
    x += stepX, y += stepY
  ) {
    end = { x, y }
  }
  return end
}

export const razorLeafAnimation: AbilityAnimation = ({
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
  const lift = casterCell[1] - caster.center - STREAM_DROP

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

  // The stream follows the line at body height, from the caster's body center.
  const start = { x: caster.x, y: caster.center + STREAM_DROP }
  const endWorld = endCell
    ? transformEntityCoordinates(endCell.x, endCell.y, flip)
    : undefined
  const dx = endWorld ? endWorld[0] - start.x : 0
  const dy = endWorld ? endWorld[1] - lift - start.y : 0
  const length = Math.hypot(dx, dy)
  const hasPath =
    !!endCell && (endCell.x !== positionX || endCell.y !== positionY)
  const dir = length > 1 ? { x: dx / length, y: dy / length } : { x: 1, y: 0 }
  const normal = { x: -dir.y, y: dir.x }
  // The convex edge leads, like a thrown sickle.
  const travelAngle = Math.atan2(dir.y, dir.x)
  const travel = hasPath ? length + OVERSHOOT : 0

  const orbitStart = random(0, Math.PI * 2)
  const lanes = [-7, 0, 7]
  const leaves = Array.from({ length: STREAM_LEAVES }, (_, index) => ({
    orbit: index < ORBIT_LEAVES,
    orbitAngle: orbitStart + (index / ORBIT_LEAVES) * Math.PI * 2,
    launch: LAUNCH_START + index * LAUNCH_STAGGER,
    lane: lanes[index % lanes.length] + random(-2, 2),
    wavePhase: random(0, Math.PI * 2),
    waveAmplitude: random(2, 4),
    size: random(13, 15)
  }))

  // Each victim is cut when the first leaf crosses its projected distance.
  const firstArrival = (distance: number) =>
    LAUNCH_START + Math.max(0, distance) / SPEED
  const contacts = hasPath
    ? victims.map((cell) => {
        const world = transformEntityCoordinates(cell.x, cell.y, flip)
        const distance =
          (world[0] - start.x) * dir.x + (world[1] - lift - start.y) * dir.y
        const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
        return {
          at: firstArrival(distance),
          sprite,
          fallback: { x: world[0], y: world[1] },
          angle: Math.atan2(dir.y, dir.x),
          overlay: addPokemonTintOverlay(scene, sprite, TINT),
          scatter: Array.from({ length: SCATTER_LEAVES }, (_, index) => ({
            angle:
              Math.atan2(dir.y, dir.x) +
              (index - 1) * 0.9 +
              random(-0.25, 0.25),
            reach: random(22, 32),
            fall: random(14, 22),
            spin: random(-0.02, 0.02),
            size: random(7, 8)
          }))
        }
      })
    : []

  const lastLeafEnd =
    LAUNCH_START + (STREAM_LEAVES - 1) * LAUNCH_STAGGER + travel / SPEED
  const lastContact = contacts.reduce((last, c) => Math.max(last, c.at), 0)
  const duration =
    Math.max(
      lastLeafEnd,
      lastContact + SCATTER_END,
      LAUNCH_START + ORBIT_GROW
    ) + 20

  const orbitPosition = (leaf: (typeof leaves)[number], elapsed: number) => {
    const radius = Phaser.Math.Linear(
      ORBIT_RADIUS[0],
      ORBIT_RADIUS[1],
      clamp01(elapsed / ORBIT_GROW)
    )
    const angle = leaf.orbitAngle + elapsed * ORBIT_SPEED
    return {
      x: start.x + Math.cos(angle) * radius,
      y: start.y + Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO,
      behind: Math.sin(angle) < 0
    }
  }

  const streamPosition = (leaf: (typeof leaves)[number], distance: number) => {
    const wave = Math.sin(distance * 0.05 + leaf.wavePhase) * leaf.waveAmplitude
    const across = leaf.lane + wave
    return {
      x: start.x + dir.x * distance + normal.x * across,
      y: start.y + dir.y * distance + normal.y * across
    }
  }

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration,
    delay,
    companions: contacts.map((contact) => contact.overlay),
    onUpdate: (elapsed) => {
      drawLeaves(elapsed)
      for (const contact of contacts) drawContact(elapsed, contact)
    }
  })

  const drawLeaves = (elapsed: number) => {
    for (const leaf of leaves) {
      const flying = elapsed - leaf.launch
      const spinAngle = travelAngle + elapsed * LEAF_SPIN
      const width = 0.8 + 0.2 * Math.abs(Math.cos(elapsed * LEAF_TUMBLE))

      if (flying < 0) {
        if (!leaf.orbit) continue
        const orbit = orbitPosition(leaf, elapsed)
        const alpha = clamp01(elapsed / ORBIT_APPEAR)
        drawBladeLeaf(
          orbit.behind ? back : front,
          orbit.x,
          orbit.y,
          spinAngle,
          leaf.size * 0.85,
          width,
          alpha
        )
        continue
      }
      if (!hasPath) continue

      const distance = flying * SPEED
      if (distance > travel) continue
      let position = streamPosition(leaf, distance)
      if (leaf.orbit) {
        // Leave the orbit smoothly instead of jumping onto the lane.
        const from = orbitPosition(leaf, leaf.launch)
        const blend = clamp01(distance / DEPARTURE_BLEND)
        const eased = blend * blend * (3 - 2 * blend)
        position = {
          x: Phaser.Math.Linear(from.x, position.x, eased),
          y: Phaser.Math.Linear(from.y, position.y, eased)
        }
      }
      const alpha =
        (leaf.orbit ? 1 : clamp01(flying / ORBIT_APPEAR)) *
        clamp01((travel - distance) / OVERSHOOT)
      if (alpha <= 0) continue

      // White motion arc swept by the leading tip as the crescent spins.
      const turn = Math.sign(LEAF_SPIN)
      const lead = spinAngle + turn * CRESCENT_TIP_ANGLE
      const trailRadius = leaf.size * 1.1
      for (let step = 0; step < SPIN_TRAIL_STEPS; step++) {
        const a0 = lead - turn * (step / SPIN_TRAIL_STEPS) * SPIN_TRAIL_SPAN
        const a1 =
          lead - turn * ((step + 1) / SPIN_TRAIL_STEPS) * SPIN_TRAIL_SPAN
        front.lineStyle(
          2,
          0xffffff,
          alpha * 0.85 * (1 - step / SPIN_TRAIL_STEPS)
        )
        front.lineBetween(
          position.x + Math.cos(a0) * trailRadius,
          position.y + Math.sin(a0) * trailRadius,
          position.x + Math.cos(a1) * trailRadius,
          position.y + Math.sin(a1) * trailRadius
        )
      }
      drawBladeLeaf(
        front,
        position.x,
        position.y,
        spinAngle,
        leaf.size,
        width,
        alpha
      )
    }
  }

  const drawContact = (elapsed: number, contact: (typeof contacts)[number]) => {
    const local = elapsed - contact.at
    const body = getPokemonAnchors(contact.sprite, contact.fallback)

    const tint =
      local < 0
        ? 0
        : local < TINT_PEAK
          ? local / TINT_PEAK
          : 1 - clamp01((local - TINT_PEAK) / (TINT_END - TINT_PEAK))
    syncPokemonTintOverlay(
      contact.overlay,
      contact.sprite?.sprite,
      tint * TINT_ALPHA
    )
    if (local < 0) return

    // Two crossed cuts across the body, the second slightly later.
    for (let cut = 0; cut < 2; cut++) {
      const cutLocal = local - cut * SLASH_STAGGER
      if (cutLocal < 0 || cutLocal > SLASH_END) continue
      const sweep = clamp01(cutLocal / SLASH_SWEEP)
      const fade =
        1 - clamp01((cutLocal - SLASH_SWEEP) / (SLASH_END - SLASH_SWEEP))
      const angle = contact.angle + (cut === 0 ? 0.9 : -0.9) + Math.PI / 2
      drawSlash(front, body.x, body.center, angle, sweep, fade)
    }

    // A few leaves knocked loose, scattering then falling.
    const scatter = clamp01(local / SCATTER_END)
    const scatterAlpha = 1 - clamp01((local - 250) / (SCATTER_END - 250))
    if (scatterAlpha <= 0) return
    const out = 1 - (1 - scatter) ** 2
    for (const leaf of contact.scatter) {
      drawBladeLeaf(
        front,
        body.x + Math.cos(leaf.angle) * leaf.reach * out,
        body.center +
          Math.sin(leaf.angle) * leaf.reach * out +
          leaf.fall * scatter * scatter,
        leaf.angle + local * leaf.spin,
        leaf.size,
        0.8,
        scatterAlpha
      )
    }
  }
}
