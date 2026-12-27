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
  getImpactCells,
  getPokemonAnchors,
  isBoardCell,
  isBoardCellObject,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage and silence are applied at the cast.
const CHARGE_END = 130
const SPEED = CELL_WIDTH / 55
const ORB_RADIUS = [5, 13]
const ORB_FORWARD = 24
const ORB_DROP = 4
const FADE_DISTANCE = CELL_WIDTH * 0.6
const ARMS = 3
const ARM_SPIN = 0.03
const ARM_SPAN = 2.4
const ARM_REACH = 15
// The arms wind into the sphere as it leaves, then follow it as orbit arcs.
const ARM_COLLAPSE_START = 95
const ARM_COLLAPSE_END = 185
const ORBIT_ARCS = 2
const ORBIT_SPIN = 0.035
const ORBIT_SPAN = 2.3
const ORBIT_FADE_IN = 70
const TRAIL_LENGTH = 56
const STREAKS = 3
const FLASH_END = 60
const BURST_SPIKES = 14
const BURST_RADIUS = [14, 38]
// Spikes are longer in the direction of travel and shorter behind.
const BURST_FORWARD = 0.4
const BURST_GROW = 120
const BURST_END = 300
const TINT_PEAK = 60
const TINT_END = 280
const TINT_ALPHA = 0.45
const SPARKS = 6
const SPARK_END = 450

const DEEP = 0x1c4fbf
const AZURE = 0x3fa8ff
const CYAN = 0xa8f0ff
const WHITE = 0xffffff
const TINT = 0x5ab8ff

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/**
 * Last board cell of the server's `effectInLine`: the supercover line from
 * the caster toward a point 12 cells away through the target. Used when the
 * payload has no `end` (sprite viewer presets).
 */
function getAuraLineEnd(
  casterX: number,
  casterY: number,
  targetX: number,
  targetY: number
) {
  const angle = Math.atan2(targetY - casterY, targetX - casterX)
  const finalX = Math.round(casterX + 12 * Math.cos(angle))
  const finalY = Math.round(casterY + 12 * Math.sin(angle))
  const nx = Math.abs(finalX - casterX)
  const ny = Math.abs(finalY - casterY)
  const signX = Math.sign(finalX - casterX)
  const signY = Math.sign(finalY - casterY)
  let end = { x: targetX, y: targetY }
  let x = casterX
  let y = casterY
  for (let ix = 0, iy = 0; ix < nx || iy < ny; ) {
    const decision = (1 + 2 * ix) * ny - (1 + 2 * iy) * nx
    if (decision === 0) {
      x += signX
      y += signY
      ix++
      iy++
    } else if (decision < 0) {
      x += signX
      ix++
    } else {
      y += signY
      iy++
    }
    if (isBoardCell(x, y)) end = { x, y }
  }
  return end
}

/** Ellipse stretched along `angle`, as a polygon (Graphics has no rotation). */
function ellipsePoints(
  x: number,
  y: number,
  radiusAlong: number,
  radiusAcross: number,
  angle: number
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const points: Phaser.Math.Vector2[] = []
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2
    const lx = Math.cos(a) * radiusAlong
    const ly = Math.sin(a) * radiusAcross
    points.push(
      new Phaser.Math.Vector2(x + cos * lx - sin * ly, y + sin * lx + cos * ly)
    )
  }
  return points
}

/** Aura orb: deep blue rim, azure body, cyan glow and a white core. */
function drawOrb(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  stretch: number,
  angle: number,
  alpha: number
) {
  const along = radius * stretch
  graphics.fillStyle(AZURE, alpha * 0.28)
  graphics.fillCircle(x, y, radius * 1.6)
  graphics.fillStyle(DEEP, alpha)
  graphics.fillPoints(ellipsePoints(x, y, along + 2, radius + 2, angle), true)
  graphics.fillStyle(AZURE, alpha)
  graphics.fillPoints(ellipsePoints(x, y, along, radius, angle), true)
  graphics.fillStyle(CYAN, alpha)
  graphics.fillPoints(
    ellipsePoints(x, y, along * 0.72, radius * 0.72, angle),
    true
  )
  // The core leans slightly forward, toward the direction of travel.
  const lead = radius * (stretch - 1) * 0.6
  graphics.fillStyle(WHITE, alpha)
  graphics.fillCircle(
    x + Math.cos(angle) * lead,
    y + Math.sin(angle) * lead,
    radius * 0.42
  )
}

/** One tapered spiral arm winding out of the charging orb. */
function drawSpiralArm(
  graphics: GameObjects.Graphics,
  center: Point,
  innerRadius: number,
  baseAngle: number,
  reachScale: number,
  alpha: number
) {
  const steps = 10
  let previous: Point | undefined
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const angle = baseAngle + u * ARM_SPAN
    const radius = innerRadius + (3 + u * ARM_REACH) * reachScale
    const point = {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius
    }
    if (previous) {
      const width = (5 * (1 - u) + 1.5) * (0.5 + 0.5 * reachScale)
      graphics.lineStyle(width, DEEP, alpha)
      graphics.lineBetween(previous.x, previous.y, point.x, point.y)
      graphics.lineStyle(Math.max(1, width - 2.5), AZURE, alpha)
      graphics.lineBetween(previous.x, previous.y, point.x, point.y)
    }
    previous = point
  }
}

/**
 * Thin ring arc wrapping the flying sphere: an ellipse narrow along the
 * travel axis and wide across it, of which only a rotating part is drawn.
 */
function drawOrbitArc(
  graphics: GameObjects.Graphics,
  center: Point,
  dir: Point,
  radius: number,
  phase: number,
  alpha: number
) {
  const normal = { x: -dir.y, y: dir.x }
  const along = radius * 0.6
  const across = radius * 1.7
  const steps = 10
  let previous: Phaser.Math.Vector2 | undefined
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const a = phase + u * ORBIT_SPAN
    const la = Math.cos(a) * along
    const ln = Math.sin(a) * across
    const point = new Phaser.Math.Vector2(
      center.x + dir.x * la + normal.x * ln,
      center.y + dir.y * la + normal.y * ln
    )
    if (previous) {
      // Thickest in the middle of the arc, tapered at both ends.
      const width = 1 + 2.5 * Math.sin(Math.PI * u)
      graphics.lineStyle(width + 1.5, DEEP, alpha)
      graphics.lineBetween(previous.x, previous.y, point.x, point.y)
      graphics.lineStyle(width, CYAN, alpha)
      graphics.lineBetween(previous.x, previous.y, point.x, point.y)
    }
    previous = point
  }
}

export const auraSphereAnimation: AbilityAnimation = ({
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

  // A replay without payload hits the aimed cell only.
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
        ? getAuraLineEnd(positionX, positionY, targetX, targetY)
        : { x: targetX, y: targetY }
  const hasPath =
    !!endCell && (endCell.x !== positionX || endCell.y !== positionY)

  // The sphere flies at the caster's chest height along the whole line.
  const lift = caster.y - caster.center - ORB_DROP
  const endWorld = endCell
    ? transformEntityCoordinates(endCell.x, endCell.y, flip)
    : undefined
  const aimX = endWorld ? endWorld[0] - caster.x : 1
  const aimY = endWorld ? endWorld[1] - lift - (caster.center + ORB_DROP) : 0
  const aimLength = Math.hypot(aimX, aimY)
  const dir =
    hasPath && aimLength > 1
      ? { x: aimX / aimLength, y: aimY / aimLength }
      : { x: flip ? -1 : 1, y: 0 }
  const travelAngle = Math.atan2(dir.y, dir.x)
  const start = {
    x: caster.x + dir.x * ORB_FORWARD,
    y: caster.center + ORB_DROP + dir.y * ORB_FORWARD
  }
  const length = endWorld
    ? Math.max(
        0,
        (endWorld[0] - start.x) * dir.x + (endWorld[1] - lift - start.y) * dir.y
      )
    : 0
  const travel = hasPath ? length + FADE_DISTANCE * 0.5 : 0

  const armOffset = random(0, Math.PI * 2)
  const streaks = Array.from({ length: STREAKS }, (_, index) => ({
    across: (index - (STREAKS - 1) / 2) * 7 + random(-1.5, 1.5),
    gap: random(10, 18),
    length: random(22, 36)
  }))

  const contacts = hasPath
    ? victims.map((cell) => {
        const world = transformEntityCoordinates(cell.x, cell.y, flip)
        const distance =
          (world[0] - start.x) * dir.x + (world[1] - lift - start.y) * dir.y
        const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
        return {
          at: CHARGE_END + Math.max(0, distance) / SPEED,
          sprite,
          fallback: { x: world[0], y: world[1] },
          overlay: addPokemonTintOverlay(scene, sprite, TINT),
          spikes: Array.from(
            { length: BURST_SPIKES },
            () => random(0.7, 1) as number
          ),
          spikeTurn: random(0, Math.PI * 2),
          sparks: Array.from({ length: SPARKS }, (_, index) => ({
            angle:
              travelAngle +
              ((index / SPARKS) * 2 - 1) * 1.6 +
              random(-0.25, 0.25),
            reach: random(26, 40),
            size: random(6, 7)
          }))
        }
      })
    : []

  const lastContact = contacts.reduce((last, c) => Math.max(last, c.at), 0)
  const duration =
    Math.max(
      CHARGE_END + travel / SPEED,
      ARM_COLLAPSE_END,
      lastContact + SPARK_END
    ) + 20

  const [front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON],
    duration,
    delay,
    companions: contacts.map((contact) => contact.overlay),
    onUpdate: (elapsed) => {
      drawCharge(elapsed)
      drawTravel(elapsed)
      for (const contact of contacts) drawContact(elapsed, contact)
    }
  })

  const orbRadius = (elapsed: number) => {
    const grow = clamp01(elapsed / CHARGE_END)
    const radius = Phaser.Math.Linear(
      ORB_RADIUS[0],
      ORB_RADIUS[1],
      1 - (1 - grow) ** 2
    )
    return radius * (1 + 0.06 * Math.sin(elapsed * 0.05))
  }

  const orbPosition = (elapsed: number) => {
    const distance = Math.max(0, elapsed - CHARGE_END) * SPEED
    return hasPath
      ? { x: start.x + dir.x * distance, y: start.y + dir.y * distance }
      : start
  }

  const drawCharge = (elapsed: number) => {
    // The Gen 5 swirl: three arms spinning around the forming sphere, then
    // winding into it as it leaves.
    const collapse = clamp01(
      (elapsed - ARM_COLLAPSE_START) / (ARM_COLLAPSE_END - ARM_COLLAPSE_START)
    )
    const armAlpha = clamp01(elapsed / 40) * (1 - collapse ** 2)
    const radius = orbRadius(elapsed)
    if (armAlpha > 0 && (hasPath || elapsed < CHARGE_END)) {
      const center = orbPosition(elapsed)
      const reachScale = 1 - collapse * collapse * (3 - 2 * collapse)
      for (let arm = 0; arm < ARMS; arm++) {
        drawSpiralArm(
          front,
          center,
          radius * (1 - collapse * 0.6),
          armOffset +
            (arm / ARMS) * Math.PI * 2 +
            elapsed * ARM_SPIN +
            collapse * collapse * 2.5,
          reachScale,
          armAlpha
        )
      }
    }
    if (elapsed < CHARGE_END) {
      drawOrb(front, start.x, start.y, radius, 1, travelAngle, 1)
    }
  }

  const drawTravel = (elapsed: number) => {
    if (!hasPath || elapsed < CHARGE_END) return
    const distance = (elapsed - CHARGE_END) * SPEED
    if (distance > travel) return
    const alpha = clamp01((travel - distance) / FADE_DISTANCE)
    if (alpha <= 0) return
    const radius = orbRadius(elapsed)
    const { x, y } = orbPosition(elapsed)
    const normal = { x: -dir.y, y: dir.x }

    // Tapered cyan wake, capped by the distance actually traveled.
    const tail = Math.min(TRAIL_LENGTH, distance)
    if (tail > 2) {
      const tailX = x - dir.x * tail
      const tailY = y - dir.y * tail
      const wake = (halfWidth: number, color: number, opacity: number) => {
        front.fillStyle(color, opacity)
        front.fillPoints(
          [
            new Phaser.Math.Vector2(
              x + normal.x * halfWidth,
              y + normal.y * halfWidth
            ),
            new Phaser.Math.Vector2(tailX, tailY),
            new Phaser.Math.Vector2(
              x - normal.x * halfWidth,
              y - normal.y * halfWidth
            )
          ],
          true
        )
      }
      wake(radius * 0.95, AZURE, alpha * 0.55)
      wake(radius * 0.5, CYAN, alpha * 0.85)
      for (const streak of streaks) {
        const from = Math.min(distance, streak.gap)
        const to = Math.min(distance, streak.gap + streak.length)
        if (to - from < 2) continue
        front.lineStyle(2, CYAN, alpha * 0.9)
        front.lineBetween(
          x - dir.x * from + normal.x * streak.across,
          y - dir.y * from + normal.y * streak.across,
          x - dir.x * to + normal.x * streak.across,
          y - dir.y * to + normal.y * streak.across
        )
      }
    }
    drawOrb(front, x, y, radius, 1.25, travelAngle, alpha)

    // Ring arcs wrapping the sphere, taking over from the collapsed arms.
    const arcAlpha = alpha * clamp01((elapsed - CHARGE_END) / ORBIT_FADE_IN)
    for (let arc = 0; arc < ORBIT_ARCS; arc++) {
      drawOrbitArc(
        front,
        { x, y },
        dir,
        radius,
        armOffset + (arc / ORBIT_ARCS) * Math.PI * 2 + elapsed * ORBIT_SPIN,
        arcAlpha
      )
    }
  }

  const drawContact = (elapsed: number, contact: (typeof contacts)[number]) => {
    const local = elapsed - contact.at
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
    if (local < 0 || local > SPARK_END) return

    const body = getPokemonAnchors(contact.sprite, contact.fallback)
    const center = { x: body.x, y: (body.y + body.center) / 2 }

    // Spiky cyan splash bursting from the target.
    if (local < BURST_END) {
      const grow = clamp01(local / BURST_GROW)
      const radius = Phaser.Math.Linear(
        BURST_RADIUS[0],
        BURST_RADIUS[1],
        1 - (1 - grow) ** 3
      )
      const fade = 1 - clamp01((local - BURST_GROW) / (BURST_END - BURST_GROW))
      const star = (scale: number) => {
        const points: Phaser.Math.Vector2[] = []
        contact.spikes.forEach((reach, index) => {
          const a = contact.spikeTurn + (index / BURST_SPIKES) * Math.PI * 2
          const a2 = a + Math.PI / BURST_SPIKES
          const bias = (angle: number) =>
            1 + BURST_FORWARD * Math.cos(angle - travelAngle)
          points.push(
            new Phaser.Math.Vector2(
              center.x + Math.cos(a) * radius * reach * bias(a) * scale,
              center.y + Math.sin(a) * radius * reach * bias(a) * scale * 1.1
            ),
            new Phaser.Math.Vector2(
              center.x + Math.cos(a2) * radius * 0.48 * bias(a2) * scale,
              center.y + Math.sin(a2) * radius * 0.48 * bias(a2) * scale * 1.1
            )
          )
        })
        return points
      }
      const outer = star(1)
      front.fillStyle(CYAN, fade * 0.8)
      front.fillPoints(outer, true)
      front.lineStyle(2, AZURE, fade * fade)
      front.strokePoints(outer, true)
      front.fillStyle(WHITE, fade * 0.9)
      front.fillPoints(star(0.5), true)
    }

    // Brief white flash where the sphere lands.
    if (local < FLASH_END) {
      const flash = local / FLASH_END
      front.fillStyle(WHITE, 1 - flash)
      front.fillCircle(center.x, center.y, 16 + 8 * flash)
    }

    // A few cyan motes scattering outward.
    const spread = clamp01(local / SPARK_END)
    const out = 1 - (1 - spread) ** 2
    const sparkAlpha = 1 - clamp01((local - 250) / (SPARK_END - 250))
    for (const spark of contact.sparks) {
      const x = center.x + Math.cos(spark.angle) * spark.reach * out
      const y = center.y + Math.sin(spark.angle) * spark.reach * out
      front.fillStyle(AZURE, sparkAlpha)
      front.fillRect(
        x - spark.size / 2 - 1,
        y - spark.size / 2 - 1,
        spark.size + 2,
        spark.size + 2
      )
      front.fillStyle(CYAN, sparkAlpha)
      front.fillRect(
        x - spark.size / 2,
        y - spark.size / 2,
        spark.size,
        spark.size
      )
    }
  }
}
