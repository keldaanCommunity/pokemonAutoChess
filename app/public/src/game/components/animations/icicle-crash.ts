import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  drawIceShard,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getPokemonAnchors,
  isBoardCell
} from "./helpers"

// Timeline in ms from the cast; damage is applied at the cast.
// One large icicle crashes on the main target, then shards spread to
// each adjacent enemy actually hit, so the move reads as a single hit.
const DURATION = 1200
const FALL = 160
const FALL_HEIGHT = 140
const ICICLE_LENGTH = 90
const ICICLE_WIDTH = 26
// The icicle stays planted in the ground this long before shattering.
const STICK = 60
const STICK_DEPTH = 6
const SHATTER = FALL + STICK
const FLASH_LIFETIME = 110
const FLASH_CORE_HOLD = 35
const SHARD_LIFETIME = 340
const SHARD_GRAVITY = 0.0005
const MAIN_SHARDS = 9
const SPREAD_TRAVEL = 130
const SPREAD_ARC = 18
const MIST_PUFFS = 4
const MIST_LIFETIME = 490
const FROST_RISE = [FALL, FALL + 180]
const FROST_FADE = [800, 1100]
const FROST_WIDTH = 80
// Pale ice marker on the ground under the main target while the icicle falls.
const SHADOW_WIDTH = [18, 60]
const SHADOW_ALPHA = [0.1, 0.4]
const FROST_EDGE_POINTS = 18
const FROST_CRYSTALS = 9
const CASTER_RISE = 240
const CASTER_RISE_HEIGHT = 90

const ICE_BODY = 0xe6eeff
const ICE_FACET = 0xb8d2fa
const ICE_EDGE = 0x6fa8f0
const FLASH_OUTER = 0x7cc4ff
const MIST = 0xeef0ff
const FROST_FILL = 0xd8e6ff
const FROST_RING = 0x8fbaf2

const random = Phaser.Math.FloatBetween

type Shard = { angle: number; speed: number; spin: number; length: number }

/** Crystal spike with its tip at (x, tipY); a negative length points it up. */
function drawIcicle(
  graphics: GameObjects.Graphics,
  x: number,
  tipY: number,
  length: number,
  width: number,
  alpha: number
) {
  const half = width / 2
  const point = (px: number, py: number) =>
    new Phaser.Math.Vector2(x + px, tipY + py)

  graphics.fillStyle(ICE_BODY, 0.3 * alpha)
  graphics.fillTriangle(
    x - half * 0.7,
    tipY - length,
    x + half * 0.7,
    tipY - length,
    x,
    tipY - length * 1.8
  )

  const outline = [
    point(0, 0),
    point(half, -length * 0.35),
    point(half * 0.8, -length),
    point(0, -length - Math.sign(length) * 2),
    point(-half * 0.8, -length),
    point(-half, -length * 0.35)
  ]
  graphics.fillStyle(ICE_BODY, 0.92 * alpha)
  graphics.fillPoints(outline, true)
  // Shaded right facet gives the crystal its volume.
  graphics.fillStyle(ICE_FACET, 0.9 * alpha)
  graphics.fillPoints(
    [
      point(0, 0),
      point(half, -length * 0.35),
      point(half * 0.8, -length),
      point(half * 0.15, -length)
    ],
    true
  )
  graphics.lineStyle(1, ICE_EDGE, 0.95 * alpha)
  graphics.strokePoints(outline, true)
  graphics.fillStyle(0xffffff, 0.95 * alpha)
  graphics.fillRect(
    x - half * 0.45,
    tipY - length * 0.88,
    Math.max(1, width / 10),
    length * 0.55
  )
}

function makeShards(
  count: number,
  fan: number,
  speed: [number, number],
  length: [number, number]
): Shard[] {
  return Array.from({ length: count }, (_, index) => ({
    angle:
      -Math.PI / 2 +
      fan * ((index / Math.max(1, count - 1)) * 2 - 1) +
      random(-0.15, 0.15),
    speed: random(speed[0], speed[1]),
    spin: random(-0.02, 0.02),
    length: random(length[0], length[1])
  }))
}

/** Shatter flash and flying splinters, `local` ms after contact. */
function drawShatter(
  front: GameObjects.Graphics,
  x: number,
  y: number,
  local: number,
  flashSize: number,
  strong: boolean,
  shards: Shard[]
) {
  if (local < 0) return
  const flash = local / FLASH_LIFETIME
  if (flash < 1) {
    const size = flashSize * (0.45 + 0.55 * flash)
    drawFourPointStar(front, x, y, size, FLASH_OUTER, 1 - flash)
    const hold = strong ? FLASH_CORE_HOLD : 0
    const coreAlpha =
      local < hold ? 1 : 1 - clamp01((local - hold) / FLASH_LIFETIME)
    drawFourPointStar(
      front,
      x,
      y,
      size * (strong ? 0.7 : 0.55),
      0xffffff,
      coreAlpha
    )
    if (local < hold) {
      front.fillStyle(0xffffff, 0.85)
      front.fillCircle(x, y, flashSize * 0.22)
    }
  }
  const s = local / SHARD_LIFETIME
  if (s >= 1) return
  for (const shard of shards) {
    drawIceShard(
      front,
      x + Math.cos(shard.angle) * shard.speed * local,
      y +
        Math.sin(shard.angle) * shard.speed * local +
        SHARD_GRAVITY * local * local,
      shard.angle + Math.PI / 2 + shard.spin * local,
      shard.length,
      shard.length * 0.4,
      1 - s * s,
      ICE_BODY,
      ICE_EDGE
    )
  }
}

export const icicleCrashAnimation: AbilityAnimation = ({
  scene,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  data,
  positionX,
  positionY
}) => {
  const hasCaster = isBoardCell(positionX, positionY)
  const casterCell = hasCaster
    ? transformEntityCoordinates(positionX, positionY, flip)
    : [0, 0]
  const casterSprite = hasCaster
    ? findPokemonAt(pokemonsOnBoard, positionX, positionY)
    : undefined

  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const targetSprite = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined

  const mainShards = makeShards(
    MAIN_SHARDS,
    Math.PI * 0.4,
    [0.05, 0.09],
    [7, 11]
  )
  // Irregular frost rim and small crystals growing on it.
  const frostEdge = Array.from({ length: FROST_EDGE_POINTS }, () =>
    random(0.86, 1.06)
  )
  const frostCrystals = Array.from({ length: FROST_CRYSTALS }, (_, index) => ({
    angle: (index / FROST_CRYSTALS) * Math.PI * 2 + random(-0.25, 0.25),
    radius: random(0.7, 0.95),
    length: random(4, 6.5),
    tilt: random(-0.35, 0.35)
  }))
  const mist = Array.from({ length: MIST_PUFFS }, (_, index) => ({
    start: SHATTER + 30 + index * 50 + random(0, 25),
    angle: (index / MIST_PUFFS) * Math.PI * 2 + random(-0.35, 0.35),
    size: random(14, 18),
    phase: random(0, Math.PI * 2)
  }))

  // Spread: one shard thrown from the main impact to each other enemy hit.
  const victims = hasTarget
    ? getImpactCells(data)
        .filter((cell) => cell.x !== targetX || cell.y !== targetY)
        .map((cell) => ({
          sprite: findPokemonAt(pokemonsOnBoard, cell.x, cell.y),
          fallback: transformEntityCoordinates(cell.x, cell.y, flip),
          start: SHATTER + random(0, 20),
          splinters: makeShards(3, Math.PI * 0.45, [0.06, 0.1], [5, 7])
        }))
    : []

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.HIT_FX_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    onUpdate: (elapsed) => {
      if (hasCaster) drawCaster(elapsed)
      if (!hasTarget) return
      const anchors = getPokemonAnchors(
        targetSprite,
        { x: targetCell[0], y: targetCell[1] },
        60
      )
      drawTarget(elapsed, anchors)
      for (const victim of victims) drawVictim(victim, elapsed, anchors)
    }
  })

  const drawMistPuff = (
    x: number,
    y: number,
    angle: number,
    size: number,
    phase: number,
    p: number,
    reach: number
  ) => {
    if (p < 0 || p >= 1) return
    const spread = reach * (0.5 + 0.5 * Phaser.Math.Easing.Quadratic.Out(p))
    const alpha = clamp01(p * 6) * (1 - p) ** 1.3
    drawSmokeCloud(
      Math.sin(angle) < 0 ? back : front,
      x + Math.cos(angle) * spread,
      y + Math.sin(angle) * spread * GROUND_EFFECT_HEIGHT_RATIO - 4 - p * 5,
      size * (0.7 + p * 0.5),
      size * (0.55 + p * 0.35),
      MIST,
      0.9 * alpha,
      phase + p * 2
    )
  }

  // A single cold crystal launched skyward from the caster at the cast.
  const drawCaster = (elapsed: number) => {
    if (elapsed > CASTER_RISE) return
    const { x, top } = getPokemonAnchors(
      casterSprite,
      { x: casterCell[0], y: casterCell[1] },
      60
    )
    const glow = 1 - clamp01(elapsed / 120)
    if (glow > 0) {
      drawFourPointStar(
        front,
        x,
        top + 2,
        12 * (1.3 - glow * 0.3),
        FLASH_OUTER,
        glow
      )
      drawFourPointStar(front, x, top + 2, 6, 0xffffff, glow)
    }
    const r = elapsed / CASTER_RISE
    drawIcicle(
      front,
      x,
      top - Phaser.Math.Easing.Quadratic.In(r) * CASTER_RISE_HEIGHT,
      -18,
      7,
      clamp01(r * 6) * (1 - clamp01((r - 0.6) / 0.4))
    )
  }

  const drawTarget = (
    elapsed: number,
    { x, y, top }: { x: number; y: number; top: number }
  ) => {
    const frost =
      clamp01((elapsed - FROST_RISE[0]) / (FROST_RISE[1] - FROST_RISE[0])) *
      (1 - clamp01((elapsed - FROST_FADE[0]) / (FROST_FADE[1] - FROST_FADE[0])))
    if (frost > 0) {
      const grow = Phaser.Math.Easing.Quadratic.Out(
        clamp01((elapsed - FROST_RISE[0]) / (FROST_RISE[1] - FROST_RISE[0]))
      )
      const rx = (FROST_WIDTH * (0.6 + 0.4 * grow)) / 2
      const ry = rx * GROUND_EFFECT_HEIGHT_RATIO
      const rim = frostEdge.map((jitter, index) => {
        const angle = (index / FROST_EDGE_POINTS) * Math.PI * 2
        return new Phaser.Math.Vector2(
          x + Math.cos(angle) * rx * jitter,
          y + 2 + Math.sin(angle) * ry * jitter
        )
      })
      ground.fillStyle(FROST_FILL, 0.32 * frost)
      ground.fillPoints(rim, true)
      ground.lineStyle(2, FROST_RING, 0.55 * frost)
      ground.strokePoints(rim, true)
      for (const crystal of frostCrystals) {
        drawIceShard(
          ground,
          x + Math.cos(crystal.angle) * rx * crystal.radius,
          y + 2 + Math.sin(crystal.angle) * ry * crystal.radius,
          crystal.tilt,
          crystal.length * grow,
          crystal.length * 0.45 * grow,
          0.85 * frost,
          ICE_BODY,
          ICE_EDGE
        )
      }
    }

    if (elapsed < SHATTER) {
      const approach = Phaser.Math.Easing.Quadratic.In(clamp01(elapsed / FALL))
      const width = Phaser.Math.Linear(
        SHADOW_WIDTH[0],
        SHADOW_WIDTH[1],
        approach
      )
      const alpha = Phaser.Math.Linear(
        SHADOW_ALPHA[0],
        SHADOW_ALPHA[1],
        approach
      )
      const height = width * GROUND_EFFECT_HEIGHT_RATIO
      ground.fillStyle(FROST_RING, alpha)
      ground.fillEllipse(x, y + 2, width, height)
      ground.lineStyle(1.5, FROST_FILL, alpha * 1.7)
      ground.strokeEllipse(x, y + 2, width, height)
    }

    const landY = y + 4
    if (elapsed < FALL) {
      const t = elapsed / FALL
      const sourceY = Math.min(top, y - 50) - FALL_HEIGHT
      drawIcicle(
        front,
        x,
        Phaser.Math.Linear(sourceY, landY, Phaser.Math.Easing.Quadratic.In(t)),
        ICICLE_LENGTH,
        ICICLE_WIDTH,
        clamp01(t * 5)
      )
    } else if (elapsed < SHATTER) {
      // Planted: tip sunk into the ground, body briefly compressed.
      const squash = 1 - 0.08 * Math.sin(((elapsed - FALL) / STICK) * Math.PI)
      drawIcicle(
        front,
        x,
        landY + STICK_DEPTH,
        ICICLE_LENGTH * squash,
        ICICLE_WIDTH * (2 - squash),
        1
      )
    }

    drawShatter(front, x, y - 10, elapsed - SHATTER, 30, true, mainShards)

    for (const puff of mist) {
      drawMistPuff(
        x,
        y,
        puff.angle,
        puff.size,
        puff.phase,
        (elapsed - puff.start) / MIST_LIFETIME,
        34
      )
    }
  }

  const drawVictim = (
    victim: (typeof victims)[number],
    elapsed: number,
    origin: { x: number; y: number }
  ) => {
    const local = elapsed - victim.start
    if (local < 0) return
    const { x, y } = getPokemonAnchors(
      victim.sprite,
      { x: victim.fallback[0], y: victim.fallback[1] },
      60
    )
    const startX = origin.x
    const startY = origin.y - 10
    const endY = y - 10
    const t = local / SPREAD_TRAVEL
    if (t < 1) {
      const shardX = Phaser.Math.Linear(startX, x, t)
      const shardY =
        Phaser.Math.Linear(startY, endY, t) - Math.sin(t * Math.PI) * SPREAD_ARC
      // Orient the shard's point along its arc.
      const dx = x - startX
      const dy = endY - startY - Math.cos(t * Math.PI) * Math.PI * SPREAD_ARC
      drawIceShard(
        front,
        shardX,
        shardY,
        Math.atan2(dy, dx) + Math.PI / 2,
        16,
        6,
        clamp01(t * 6),
        ICE_BODY,
        ICE_EDGE
      )
    }
    const contact = local - SPREAD_TRAVEL
    drawShatter(front, x, endY, contact, 18, false, victim.splinters)
  }
}
