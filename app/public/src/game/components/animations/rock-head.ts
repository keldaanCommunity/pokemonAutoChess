import Phaser, { type GameObjects } from "phaser"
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
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  getSpriteFrameTimes,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

/** Headbutt frame of each user's ability sprite, at natural speed. */
const SPRITE_STRIKES: Record<string, { duration: number; strike: number }> = {
  // Bite: frame 4 lunges after 1+1+2+2 units.
  [PkmIndex[Pkm.TYRUNT]]: {
    duration: 32 * DURATION_UNIT_MS,
    strike: 6 * DURATION_UNIT_MS
  },
  // Attack: frame 5 lunges after 2+2+6+1+1 units.
  [PkmIndex[Pkm.TYRANTRUM]]: {
    duration: 29 * DURATION_UNIT_MS,
    strike: 12 * DURATION_UNIT_MS
  }
}
const DEFAULT_CONTACT = 300
// One 60 Hz frame plus a margin for strikes on a frame boundary.
const SPRITE_LEAD = 1000 / 60 + 1

const BURST_GROW = 40
const BURST_HOLD = 70
const BURST_BREAK = 170
const DEBRIS_COUNT = 8
const DUST_COUNT = 4
const TAIL = 520

const CRACK_COUNT = 5
const CRACK_GROW = 70
const CRACK_FADE_START = 160
const CRACK_FADE = 150

// Palette of the ROCK auto-attack hit (auto-attack-projectiles/rock.ts).
const ROCK_WHITE = 0xffffff
const ROCK_LIGHT = 0xfff79c
const ROCK_HIGH = 0xd6bd63
const ROCK_MID = 0xb58421
const ROCK_SHADE = 0xa55a18
const ROCK_DARK = 0x733900
const CRACK_RIM = 0xa99c88
const DUST = 0xd8c49a
const TARGET_TINT = 0xc9a050
const CASTER_TINT = 0x8f8a84

type Debris = {
  angle: number
  distance: number
  landY: number
  lift: number
  life: number
  delay: number
  size: number
  rotation: number
  spin: number
  color: number
  shape: number[]
}

type BurstPoint = {
  x: number
  y: number
  /** Barycentric positions of the dark speckles in the wedge ending here. */
  speckles: { u: number; v: number }[]
}

type Crack = {
  points: { x: number; y: number }[]
  width: number
}

type Puff = {
  dx: number
  dy: number
  drift: number
  size: number
  delay: number
  phase: number
}

const snap = (value: number) => Math.round(value / 2) * 2

function drawWedges(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  points: BurstPoint[],
  scale: number,
  split: number,
  alpha: number
) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const midX = (a.x + b.x) / 2
    const midY = (a.y + b.y) / 2
    const length = Math.hypot(midX, midY) || 1
    const offsetX = x + (midX / length) * split
    const offsetY = y + (midY / length) * split
    // Triangle from the center to two outer points, shrunk toward its centroid.
    const cx = (a.x + b.x) / 3
    const cy = (a.y + b.y) / 3
    const at = (px: number, py: number, inset: number) =>
      new Phaser.Math.Vector2(
        snap(offsetX + (cx + (px - cx) * inset) * scale),
        snap(offsetY + (cy + (py - cy) * inset) * scale)
      )
    const wedge = (inset: number) =>
      [{ x: 0, y: 0 }, a, b].map((point) => at(point.x, point.y, inset))

    graphics.fillStyle(ROCK_DARK, alpha * alpha)
    graphics.fillPoints(wedge(1), true)
    graphics.fillStyle(i % 2 === 0 ? ROCK_HIGH : ROCK_MID, alpha)
    graphics.fillPoints(wedge(0.72), true)

    // Light facet along the outer edge.
    const outerA = at(a.x, a.y, 0.72)
    const outerB = at(b.x, b.y, 0.72)
    const inner = at(cx + (midX - cx) * 0.55, cy + (midY - cy) * 0.55, 0.72)
    graphics.fillStyle(i % 2 === 0 ? ROCK_LIGHT : ROCK_HIGH, alpha)
    graphics.fillTriangle(
      outerA.x,
      outerA.y,
      outerB.x,
      outerB.y,
      inner.x,
      inner.y
    )

    // Dark speckles inside the stone.
    graphics.fillStyle(ROCK_SHADE, alpha)
    for (const { u, v } of b.speckles) {
      const point = at(a.x * u + b.x * v, a.y * u + b.y * v, 0.72)
      graphics.fillRect(point.x, point.y, 2, 2)
    }
  }
}

function drawCrack(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  crack: Crack,
  reveal: number,
  alpha: number
) {
  const count = crack.points.length - 1
  const shown = reveal * count
  for (const [color, widthScale, layerAlpha] of [
    [CRACK_RIM, 1, 0.85],
    [ROCK_DARK, 0.55, 1]
  ] as const) {
    for (let i = 0; i < count && i < shown; i++) {
      const from = crack.points[i]
      const to = crack.points[i + 1]
      const part = Math.min(1, shown - i)
      const taper = 1 - (i / count) * 0.65
      graphics.lineStyle(
        Math.max(2, snap(crack.width * widthScale * taper)),
        color,
        alpha * layerAlpha
      )
      graphics.lineBetween(
        snap(x + from.x),
        snap(y + from.y),
        snap(x + from.x + (to.x - from.x) * part),
        snap(y + from.y + (to.y - from.y) * part)
      )
    }
  }
}

function drawFragment(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  debris: Debris,
  rotation: number,
  alpha: number
) {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const points = debris.shape.map((radius, index) => {
    const angle = (index / debris.shape.length) * Math.PI * 2
    const px = Math.cos(angle) * radius * debris.size
    const py = Math.sin(angle) * radius * debris.size
    return new Phaser.Math.Vector2(
      snap(x + px * cos - py * sin),
      snap(y + px * sin + py * cos)
    )
  })
  graphics.fillStyle(ROCK_DARK, alpha * alpha)
  graphics.fillPoints(
    points.map(
      (point) =>
        new Phaser.Math.Vector2(
          x + (point.x - x) * 1.35,
          y + (point.y - y) * 1.35
        )
    ),
    true
  )
  graphics.fillStyle(debris.color, alpha)
  graphics.fillPoints(points, true)
  graphics.fillStyle(ROCK_LIGHT, alpha * 0.85)
  graphics.fillTriangle(
    x,
    y,
    points[0].x,
    points[0].y,
    points[1].x,
    points[1].y
  )
}

export const rockHeadAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return

  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const hasTarget =
    isBoardCell(targetX, targetY) &&
    (targetX !== positionX || targetY !== positionY)
  const [targetCellX, targetCellY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [casterCellX, casterCellY]
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const target = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const casterFallback = { x: casterCellX, y: casterCellY }
  const targetFallback = { x: targetCellX, y: targetCellY }

  const casterAnchors = getPokemonAnchors(caster, casterFallback)
  const targetAnchors = getPokemonAnchors(target, targetFallback)
  const strikeAngle = hasTarget
    ? Math.atan2(
        targetAnchors.y - casterAnchors.y,
        targetAnchors.x - casterAnchors.x
      )
    : 0
  const forwardX = Math.cos(strikeAngle)
  const forwardY = Math.sin(strikeAngle)

  // Contact on the caster's headbutt frame, sped up like its sprite. The
  // effect's tween runs one 60 Hz frame behind the sprite: start a frame early
  // so both show in the same frame.
  const strike = caster && SPRITE_STRIKES[caster.pokemon.index]
  const contact = strike
    ? Math.max(
        0,
        getSpriteFrameTimes(caster, Ability.ROCK_HEAD, strike.duration, [
          strike.strike
        ])[0] - SPRITE_LEAD
      )
    : DEFAULT_CONTACT

  // Angular stone burst, longer ahead of the blow than behind it.
  const burstPoints: BurstPoint[] = Array.from({ length: 9 }, (_, index) => {
    const angle =
      strikeAngle +
      (index / 9) * Math.PI * 2 +
      Phaser.Math.FloatBetween(-0.12, 0.12)
    const radius =
      (index % 2 === 0 ? 25 : 12) * Phaser.Math.FloatBetween(0.88, 1.1)
    const along = Math.cos(angle - strikeAngle)
    const stretch = 1 + along * 0.4
    return {
      x: Math.cos(angle) * radius * stretch,
      y: Math.sin(angle) * radius * stretch * 0.85,
      speckles: Array.from({ length: 2 }, () => {
        const u = Phaser.Math.FloatBetween(0.2, 0.5)
        return { u, v: Phaser.Math.FloatBetween(0.15, 0.85 - u) }
      })
    }
  })

  // Ground cracks spreading from under the target, on the ground ellipse.
  const cracks: Crack[] = Array.from({ length: CRACK_COUNT }, (_, index) => {
    const angle =
      (index / CRACK_COUNT) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.3, 0.3)
    const length = Phaser.Math.FloatBetween(28, 40)
    const segments = 3
    return {
      width: Phaser.Math.FloatBetween(8, 10),
      points: Array.from({ length: segments + 1 }, (_, step) => {
        const distance = 6 + (length - 6) * (step / segments)
        const side =
          step === 0
            ? 0
            : (step % 2 === 0 ? 1 : -1) * Phaser.Math.FloatBetween(2, 5)
        const along = angle + side / distance
        return {
          x: Math.cos(along) * distance,
          y: Math.sin(along) * distance * GROUND_EFFECT_HEIGHT_RATIO
        }
      })
    }
  })

  const debris: Debris[] = Array.from({ length: DEBRIS_COUNT }, (_, index) => ({
    angle:
      strikeAngle +
      ((index / (DEBRIS_COUNT - 1)) * 2 - 1) * 1.05 +
      Phaser.Math.FloatBetween(-0.12, 0.12),
    distance: Phaser.Math.FloatBetween(16, 30),
    landY: Phaser.Math.FloatBetween(-6, 8),
    lift: Phaser.Math.FloatBetween(10, 20),
    life: Phaser.Math.FloatBetween(260, 340),
    delay: Phaser.Math.FloatBetween(0, 40),
    size: Phaser.Math.FloatBetween(3.5, 5.5),
    rotation: Phaser.Math.FloatBetween(0, Math.PI * 2),
    spin: Phaser.Math.FloatBetween(-0.02, 0.02),
    color: [ROCK_HIGH, ROCK_MID, ROCK_SHADE][index % 3],
    shape: Array.from({ length: 5 }, () => Phaser.Math.FloatBetween(0.75, 1.2))
  }))

  const puffs: Puff[] = Array.from({ length: DUST_COUNT }, (_, index) => {
    const side = index % 2 === 0 ? -1 : 1
    return {
      dx: side * Phaser.Math.FloatBetween(10, 22),
      dy: Phaser.Math.FloatBetween(-2, 4),
      drift: side * Phaser.Math.FloatBetween(10, 18),
      size: Phaser.Math.FloatBetween(9, 13),
      delay: 50 + index * 25,
      phase: Phaser.Math.FloatBetween(0, Math.PI * 2)
    }
  })

  const casterTint = addPokemonTintOverlay(scene, caster, CASTER_TINT)
  const targetTint = hasTarget
    ? addPokemonTintOverlay(scene, target, TARGET_TINT)
    : undefined

  const [ground, dust, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.HIT_FX_ABOVE_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ] as const,
    duration: contact + TAIL,
    delay,
    companions: [casterTint, targetTint],
    onUpdate: (elapsed) => {
      // The caster hardens to stone during the lunge, then wears off.
      const harden =
        0.6 *
        clamp01(elapsed / Math.max(1, contact)) ** 2 *
        (1 - clamp01((elapsed - contact) / 120))
      syncPokemonTintOverlay(
        casterTint,
        caster?.sprite,
        (caster?.sprite.alpha ?? 1) * harden
      )

      if (!hasTarget) return
      const t = elapsed - contact

      // White flash on contact, turning to stone before it fades.
      const tint =
        t < 0
          ? 0
          : t < 40
            ? 0.7
            : Phaser.Math.Linear(0.7, 0.5, clamp01((t - 40) / 60)) *
              (1 - clamp01((t - 100) / 180))
      syncPokemonTintOverlay(
        targetTint,
        target?.sprite,
        (target?.sprite.alpha ?? 1) * tint
      )
      targetTint?.setTint(
        interpolateColor(ROCK_WHITE, TARGET_TINT, clamp01((t - 40) / 70))
      )
      if (t < 0) return

      const hit = getPokemonAnchors(target, targetFallback)
      const burstX = hit.x - forwardX * 12
      const burstY = Phaser.Math.Linear(hit.y, hit.center, 0.75) - forwardY * 8

      // Ground cracks: open fast, hold, then fade.
      const crackReveal = Phaser.Math.Easing.Cubic.Out(clamp01(t / CRACK_GROW))
      const crackAlpha = 1 - clamp01((t - CRACK_FADE_START) / CRACK_FADE)
      if (crackAlpha > 0) {
        for (const crack of cracks) {
          drawCrack(ground, hit.x, hit.y, crack, crackReveal, crackAlpha)
        }
      }

      // Dust at the target's feet.
      for (const puff of puffs) {
        const life = clamp01((t - puff.delay) / 420)
        if (life <= 0 || life >= 1) continue
        const eased = 1 - (1 - life) ** 2
        drawSmokeCloud(
          dust,
          hit.x + puff.dx + puff.drift * eased,
          hit.y + puff.dy - eased * 6,
          puff.size * (0.6 + 0.6 * eased),
          puff.size * (0.6 + 0.6 * eased) * 0.6,
          DUST,
          0.75 * (1 - life) ** 1.5,
          puff.phase + life * 2
        )
      }

      // Stone burst: grows, holds at full strength, then cracks apart.
      const grow = clamp01(t / BURST_GROW)
      const breaking = clamp01((t - BURST_HOLD) / BURST_BREAK)
      if (breaking < 1) {
        const scale =
          (0.55 + 0.45 * Phaser.Math.Easing.Back.Out(grow)) *
          (1 - breaking * 0.45)
        const alpha = 1 - breaking ** 1.5
        drawWedges(
          front,
          burstX,
          burstY,
          burstPoints,
          scale,
          breaking * 10,
          alpha
        )
        const core = 1 - clamp01((t - 70) / 80)
        if (core > 0) {
          front.fillStyle(t < 35 ? ROCK_WHITE : ROCK_LIGHT, core)
          front.fillPoints(
            burstPoints.map(
              (point) =>
                new Phaser.Math.Vector2(
                  snap(burstX + point.x * scale * 0.42),
                  snap(burstY + point.y * scale * 0.42)
                )
            ),
            true
          )
        }
      }

      // Faceted fragments thrown forward, falling to the ground.
      for (const piece of debris) {
        const local = t - piece.delay
        if (local < 0) continue
        const u = clamp01(local / piece.life)
        const fade = 1 - clamp01((local - piece.life) / 80)
        if (fade <= 0) continue
        const startX = burstX
        const startY = burstY
        const endX = hit.x + Math.cos(piece.angle) * piece.distance
        const endY =
          hit.y + Math.sin(piece.angle) * piece.distance * 0.5 + piece.landY
        const x = Phaser.Math.Linear(startX, endX, 1 - (1 - u) ** 1.6)
        const y =
          Phaser.Math.Linear(startY, endY, u * u) - piece.lift * 4 * u * (1 - u)
        drawFragment(
          front,
          x,
          y,
          piece,
          piece.rotation + piece.spin * Math.min(local, piece.life),
          fade
        )
      }
    }
  })
}
