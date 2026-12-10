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
const DURATION = 1260
const MAIN_ICICLES = 5
const MAIN_STAGGER = 75
const FALL = 130
// The icicle stays planted in the ground this long before shattering.
const STICK = 60
const STICK_DEPTH = 4
const FALL_HEIGHT = 110
const LAND_SPREAD = 26
const FLASH_LIFETIME = 110
const FLASH_CORE_HOLD = 35
const SHARD_LIFETIME = 320
const SHARD_GRAVITY = 0.0005
const SECONDARY_START = FALL + 60
const SECONDARY_STAGGER = 40
const MIST_PUFFS = 4
const MIST_LIFETIME = 700
const FROST_RISE = [FALL, FALL + 180]
const FROST_FADE = [800, 1100]
const FROST_WIDTH = 80
const FROST_EDGE_POINTS = 18
const FROST_CRYSTALS = 9
const CASTER_CRYSTALS = 4
const CASTER_RISE = 220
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
type Icicle = {
  start: number
  offsetX: number
  offsetY: number
  length: number
  width: number
  front: boolean
  shards: Shard[]
}

/** Downward crystal spike with its tip at (x, tipY) and a faint streak above. */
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
    point(0, -length - 2),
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
  graphics.fillRect(x - half * 0.45, tipY - length * 0.88, 1, length * 0.55)
}

function makeShards(count: number): Shard[] {
  return Array.from({ length: count }, (_, index) => ({
    angle:
      -Math.PI * 0.92 +
      (index / Math.max(1, count - 1)) * Math.PI * 0.84 +
      random(-0.15, 0.15),
    speed: random(0.07, 0.13),
    spin: random(-0.02, 0.02),
    length: random(6, 9)
  }))
}

/** Icicle fall, then its shatter flash and shards at the landing point. */
function drawIcicleStrike(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  icicle: Icicle,
  elapsed: number,
  x: number,
  y: number,
  sourceY: number,
  flashSize: number,
  strongFlash: boolean
) {
  const landX = x + icicle.offsetX
  const landY = y + icicle.offsetY
  const t = (elapsed - icicle.start) / FALL
  if (t >= 0 && t < 1) {
    drawIcicle(
      icicle.front ? front : back,
      landX,
      Phaser.Math.Linear(sourceY, landY, Phaser.Math.Easing.Quadratic.In(t)),
      icicle.length,
      icicle.width,
      clamp01(t * 5)
    )
  }

  // Planted: tip sunk into the ground, body slightly compressed by the blow.
  const planted = elapsed - icicle.start - FALL
  if (planted >= 0 && planted < STICK) {
    const squash = 1 - 0.08 * Math.sin((planted / STICK) * Math.PI)
    drawIcicle(
      icicle.front ? front : back,
      landX,
      landY + STICK_DEPTH,
      icicle.length * squash,
      icicle.width * (2 - squash),
      1
    )
  }

  const local = planted - STICK
  if (local < 0) return
  const flash = local / FLASH_LIFETIME
  if (flash < 1) {
    const size = flashSize * (0.45 + 0.55 * flash)
    drawFourPointStar(front, landX, landY - 4, size, FLASH_OUTER, 1 - flash)
    const coreAlpha =
      strongFlash && local < FLASH_CORE_HOLD
        ? 1
        : 1 -
          clamp01(
            (local - (strongFlash ? FLASH_CORE_HOLD : 0)) / FLASH_LIFETIME
          )
    const core = strongFlash ? 0.7 : 0.55
    drawFourPointStar(front, landX, landY - 4, size * core, 0xffffff, coreAlpha)
    if (strongFlash && local < FLASH_CORE_HOLD) {
      front.fillStyle(0xffffff, 0.85)
      front.fillCircle(landX, landY - 4, flashSize * 0.22)
    }
  }
  const s = local / SHARD_LIFETIME
  if (s < 1) {
    for (const shard of icicle.shards) {
      drawIceShard(
        front,
        landX + Math.cos(shard.angle) * shard.speed * local,
        landY -
          4 +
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
  const casterCrystals = Array.from(
    { length: CASTER_CRYSTALS },
    (_, index) => ({
      start: index * 35 + random(0, 15),
      offsetX: random(-10, 10),
      drift: random(-6, 6),
      length: random(12, 16),
      width: random(5, 6)
    })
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

  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const targetSprite = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined

  // Two of the five land behind the target for volume.
  const mainIcicles: Icicle[] = Array.from(
    { length: MAIN_ICICLES },
    (_, index) => {
      const front = index % 2 === 0
      return {
        start: index * MAIN_STAGGER + random(0, 15),
        offsetX: random(-LAND_SPREAD, LAND_SPREAD),
        offsetY: front ? random(0, 9) : random(-9, -2),
        length: random(42, 50),
        width: random(12, 14),
        front,
        shards: makeShards(index % 2 === 0 ? 5 : 4)
      }
    }
  )
  const mist = Array.from({ length: MIST_PUFFS }, (_, index) => ({
    start: 250 + index * 60 + random(0, 25),
    angle: (index / MIST_PUFFS) * Math.PI * 2 + random(-0.35, 0.35),
    size: random(14, 18),
    phase: random(0, Math.PI * 2)
  }))

  const secondaries = getImpactCells(data)
    .filter((cell) => !hasTarget || cell.x !== targetX || cell.y !== targetY)
    .map((cell, index) => {
      const fallback = transformEntityCoordinates(cell.x, cell.y, flip)
      return {
        sprite: findPokemonAt(pokemonsOnBoard, cell.x, cell.y),
        fallback,
        icicle: {
          start: SECONDARY_START + index * SECONDARY_STAGGER + random(0, 20),
          offsetX: random(-6, 6),
          offsetY: random(1, 5),
          length: random(32, 36),
          width: 10,
          front: true,
          shards: makeShards(3)
        } satisfies Icicle,
        puff: {
          angle: random(0, Math.PI * 2),
          size: random(10, 13),
          phase: random(0, Math.PI * 2)
        }
      }
    })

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
      if (hasTarget) drawTarget(elapsed)
      for (const victim of secondaries) drawSecondary(victim, elapsed)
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

  // Cold crystals launched skyward from the caster at the cast.
  const drawCaster = (elapsed: number) => {
    if (elapsed > CASTER_RISE + CASTER_CRYSTALS * 50) return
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
    for (const crystal of casterCrystals) {
      const r = (elapsed - crystal.start) / CASTER_RISE
      if (r < 0 || r >= 1) continue
      const rise = Phaser.Math.Easing.Quadratic.In(r)
      drawIcicle(
        front,
        x + crystal.offsetX + crystal.drift * r,
        top - rise * CASTER_RISE_HEIGHT,
        -crystal.length,
        crystal.width,
        clamp01(r * 6) * (1 - clamp01((r - 0.6) / 0.4))
      )
    }
  }

  const drawTarget = (elapsed: number) => {
    const { x, y, top } = getPokemonAnchors(
      targetSprite,
      { x: targetCell[0], y: targetCell[1] },
      60
    )
    const sourceY = Math.min(top, y - 50) - FALL_HEIGHT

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

    for (const icicle of mainIcicles) {
      drawIcicleStrike(back, front, icicle, elapsed, x, y, sourceY, 24, true)
    }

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

  const drawSecondary = (
    victim: (typeof secondaries)[number],
    elapsed: number
  ) => {
    if (elapsed < victim.icicle.start) return
    const { x, y, top } = getPokemonAnchors(
      victim.sprite,
      { x: victim.fallback[0], y: victim.fallback[1] },
      60
    )
    const sourceY = Math.min(top, y - 40) - FALL_HEIGHT * 0.8
    drawIcicleStrike(
      back,
      front,
      victim.icicle,
      elapsed,
      x,
      y,
      sourceY,
      14,
      false
    )
    drawMistPuff(
      x,
      y,
      victim.puff.angle,
      victim.puff.size,
      victim.puff.phase,
      (elapsed - victim.icicle.start - FALL - STICK) / (MIST_LIFETIME * 0.8),
      18
    )
  }
}
