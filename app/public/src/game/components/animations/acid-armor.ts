import Phaser, { type GameObjects } from "phaser"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; the DEF gain is applied at the cast.
export const ACID_ARMOR_DURATION = 1000
const ENVELOPE_GROW = [0, 220]
// The acid film tightens onto the body and hardens: the buff cue.
const HARDEN = [520, 760]
const FADE = [760, 1000]
// Envelope rims: tinted copies of the caster offset in 8 directions behind it.
const RIM_DIRECTIONS = 8
const OUTER_RADIUS = 7
const INNER_RADIUS = 3.5
const HARDENED_RADIUS = 2
const OUTER_ALPHA = 0.3
const INNER_ALPHA = 0.45
const FRONT_ALPHA = 0.3
const TENDRIL_COUNT = 7
const TENDRIL_LIFETIME = 420
const TENDRIL_SEGMENTS = 10
const TENDRIL_WIDTH = 8
// Widest point of a wisp, as a fraction of its length from the base.
const TENDRIL_BULGE = 0.3
const DRIP_COUNT = 4
const DRIP_SLIDE = 220
const SPLAT_LIFETIME = 160
// Passive cue on a melee attacker losing DEF: brief corrosion tint and 2 wisps.
const CONTACT_DURATION = 800
const CONTACT_TINT_PEAK = 100
const CONTACT_TINT_HOLD = 380
const CONTACT_TINT_END = 620
const CONTACT_TINT_ALPHA = 0.65
const CONTACT_TENDRIL_LIFETIME = 560
const CONTACT_TENDRIL_SIZE = 0.9
const CONTACT_TENDRIL_STAGGER = 80

const ACID_DARK = 0x4a1580
const ACID = 0x9b3cf0
const ACID_LIGHT = 0xd88cff
const ACID_CORE = 0xf0d0ff
const ACID_FRONT = 0xb24dff
// Green of Goodra's spots, sampled from its sprite, for some of the wisps.
const SLIME_GREEN_LIGHT = 0xb4ea8c
const SLIME_GREEN = 0x6bc04d
const SLIME_GREEN_DARK = 0x3f6e33
const GREEN_TENDRILS = new Set([1, 2, 5])
const GREEN_DRIPS = new Set([1, 2])

/** Wisp width along its length: thin at the base, widest near the bulge, pointed tip. */
function tendrilWidth(u: number) {
  return u < TENDRIL_BULGE
    ? 1 + (TENDRIL_WIDTH - 1) * Math.sin((Math.PI / 2) * (u / TENDRIL_BULGE))
    : 1 + (TENDRIL_WIDTH - 1) * (1 - (u - TENDRIL_BULGE) / (1 - TENDRIL_BULGE))
}

/** Fills a tapered ribbon along `points`, `scale` times the wisp width. */
function fillRibbon(
  graphics: Phaser.GameObjects.Graphics,
  points: { u: number; x: number; y: number }[],
  scale: number
) {
  const left: Phaser.Math.Vector2[] = []
  const right: Phaser.Math.Vector2[] = []
  points.forEach((point, index) => {
    const prev = points[Math.max(0, index - 1)]
    const next = points[Math.min(points.length - 1, index + 1)]
    const dx = next.x - prev.x
    const dy = next.y - prev.y
    const length = Math.hypot(dx, dy) || 1
    const half = (tendrilWidth(point.u) * scale) / 2
    const nx = (-dy / length) * half
    const ny = (dx / length) * half
    left.push(new Phaser.Math.Vector2(point.x + nx, point.y + ny))
    right.push(new Phaser.Math.Vector2(point.x - nx, point.y - ny))
  })
  graphics.fillPoints([...left, ...right.reverse()], true)
}

const random = Phaser.Math.FloatBetween

type Tendril = {
  start: number
  side: number
  green: boolean
  spread: number
  height: number
  length: number
  sway: number
  phase: number
}

type BodyFrame = {
  anchors: ReturnType<typeof getPokemonAnchors>
  bodyHeight: number
  halfWidth: number
}

function getBodyFrame(anchors: ReturnType<typeof getPokemonAnchors>) {
  const bodyHeight = Math.max(24, anchors.y - anchors.top)
  return {
    anchors,
    bodyHeight,
    halfWidth: Phaser.Math.Clamp(bodyHeight * 0.5, 14, 32)
  }
}

function createTendril(index: number, green: boolean): Tendril {
  return {
    start: 0,
    side: index % 2 === 0 ? -1 : 1,
    green,
    // Rooted inside the upper body, behind the image, so wisps grow out of it.
    spread: random(0.2, 0.65),
    height: random(0.05, 0.35),
    length: random(30, 44),
    sway: random(3, 6),
    phase: random(0, Math.PI * 2)
  }
}

/** A wisp growing out of the body; `size` scales its length, width and sway. */
function drawTendril(
  graphics: GameObjects.Graphics,
  tendril: Tendril,
  { anchors, bodyHeight, halfWidth }: BodyFrame,
  elapsed: number,
  lifetime: number,
  fade: number,
  size = 1
) {
  const progress = clamp01((elapsed - tendril.start) / lifetime)
  if (progress <= 0 || progress >= 1) return
  const alpha = Math.min(1, progress * 4) * (1 - progress) ** 1.5 * fade
  const baseX = anchors.x + tendril.side * tendril.spread * halfWidth
  const baseY = anchors.top + tendril.height * bodyHeight
  const stretch =
    tendril.length *
    size *
    (0.2 + 0.8 * Phaser.Math.Easing.Quadratic.Out(progress))
  const points = Array.from({ length: TENDRIL_SEGMENTS + 1 }, (_, j) => {
    const u = j / TENDRIL_SEGMENTS
    return {
      u,
      x:
        baseX +
        Math.sin(tendril.phase + u * 3 + elapsed / 110) *
          tendril.sway *
          size *
          u +
        tendril.side * u * 4 * size,
      y: baseY - u * stretch
    }
  })
  graphics.fillStyle(tendril.green ? SLIME_GREEN : ACID, 0.9 * alpha)
  fillRibbon(graphics, points, size)
  graphics.fillStyle(
    tendril.green ? SLIME_GREEN_LIGHT : ACID_LIGHT,
    0.9 * alpha
  )
  fillRibbon(graphics, points, 0.4 * size)
}

/** Acid Armor passive: a melee attacker corrodes and loses DEF. */
function acidContactAnimation({
  scene,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0
}: AbilityAnimationArgs) {
  if (!isBoardCell(targetX, targetY)) return
  const [cellX, cellY] = transformEntityCoordinates(targetX, targetY, flip)
  const attacker = findPokemonAt(pokemonsOnBoard, targetX, targetY)
  const tint = addPokemonTintOverlay(scene, attacker, ACID_FRONT)
  const tendrils = [false, true, false].map((green, index) => ({
    ...createTendril(index, green),
    start: index * CONTACT_TENDRIL_STAGGER
  }))
  const fallback = { x: cellX, y: cellY }
  const [back] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON] as const,
    duration: CONTACT_DURATION,
    delay,
    companions: [tint],
    onUpdate: (elapsed) => {
      const rise = clamp01(elapsed / CONTACT_TINT_PEAK)
      const decay = clamp01(
        (elapsed - CONTACT_TINT_HOLD) / (CONTACT_TINT_END - CONTACT_TINT_HOLD)
      )
      syncPokemonTintOverlay(
        tint,
        attacker?.sprite,
        CONTACT_TINT_ALPHA * rise * (1 - decay)
      )
      const body = getBodyFrame(getPokemonAnchors(attacker, fallback))
      for (const tendril of tendrils) {
        drawTendril(
          back,
          tendril,
          body,
          elapsed,
          CONTACT_TENDRIL_LIFETIME,
          1,
          CONTACT_TENDRIL_SIZE
        )
      }
    }
  })
}

type RimCopy = {
  overlay: GameObjects.Sprite | undefined
  angle: number
  radius: number
  alpha: number
}

export const acidArmorAnimation: AbilityAnimation = (args) => {
  if (args.data?.acidContact) return acidContactAnimation(args)
  const { scene, positionX, positionY, pokemonsOnBoard, flip, delay = 0 } = args
  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)

  // Behind the image: outer rim first so the inner rim draws above it.
  const rims: RimCopy[] = [
    { tint: ACID, radius: OUTER_RADIUS, alpha: OUTER_ALPHA, offset: 0 },
    {
      tint: ACID_LIGHT,
      radius: INNER_RADIUS,
      alpha: INNER_ALPHA,
      offset: Math.PI / RIM_DIRECTIONS
    }
  ].flatMap(({ tint, radius, alpha, offset }) =>
    Array.from({ length: RIM_DIRECTIONS }, (_, index) => ({
      overlay: addPokemonTintOverlay(scene, caster, tint, true),
      angle: offset + (index * Math.PI * 2) / RIM_DIRECTIONS,
      radius,
      alpha
    }))
  )
  const front = addPokemonTintOverlay(scene, caster, ACID_FRONT)

  const tendrils = Array.from({ length: TENDRIL_COUNT }, (_, index) => ({
    ...createTendril(index, GREEN_TENDRILS.has(index)),
    start: 60 + index * 55 + random(0, 30)
  }))
  const drips = Array.from({ length: DRIP_COUNT }, (_, index) => ({
    start: 220 + index * 90 + random(0, 30),
    offset: (index % 2 === 0 ? -1 : 1) * random(0.3, 0.75),
    height: random(0.35, 0.6),
    radius: random(2.8, 3.3),
    green: GREEN_DRIPS.has(index)
  }))

  const fallback = { x: cellX, y: cellY }
  const [back, fore] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON] as const,
    duration: ACID_ARMOR_DURATION,
    delay,
    companions: [...rims.map(({ overlay }) => overlay), front],
    onUpdate: (elapsed) => {
      const grow = Phaser.Math.Easing.Quadratic.Out(
        clamp01(
          (elapsed - ENVELOPE_GROW[0]) / (ENVELOPE_GROW[1] - ENVELOPE_GROW[0])
        )
      )
      const harden = Phaser.Math.Easing.Sine.InOut(
        clamp01((elapsed - HARDEN[0]) / (HARDEN[1] - HARDEN[0]))
      )
      const fade = 1 - clamp01((elapsed - FADE[0]) / (FADE[1] - FADE[0]))
      const body = getBodyFrame(getPokemonAnchors(caster, fallback))
      const { anchors, bodyHeight, halfWidth } = body

      if (caster) {
        const source = caster.sprite
        const rimAlpha = Math.min(1, grow * 1.5) * fade
        for (const rim of rims) {
          if (!rim.overlay) continue
          syncPokemonTintOverlay(rim.overlay, source, rim.alpha * rimAlpha)
          // Undulating while liquid, then tightening onto the body.
          const wave =
            1 + 0.25 * (1 - harden) * Math.sin(elapsed / 80 + rim.angle * 2)
          const radius = Phaser.Math.Linear(
            rim.radius * grow * wave,
            HARDENED_RADIUS,
            harden
          )
          rim.overlay.setPosition(
            source.x + Math.cos(rim.angle) * radius,
            source.y + Math.sin(rim.angle) * radius
          )
        }
        syncPokemonTintOverlay(front, caster.sprite, FRONT_ALPHA * grow * fade)
      }

      for (const tendril of tendrils) {
        drawTendril(back, tendril, body, elapsed, TENDRIL_LIFETIME, fade)
      }

      for (const drip of drips) {
        const local = elapsed - drip.start
        if (local <= 0) continue
        const x = anchors.x + drip.offset * halfWidth
        const groundY = anchors.y - 2
        const r = drip.radius
        const fill = drip.green ? SLIME_GREEN : ACID
        const outline = drip.green ? SLIME_GREEN_DARK : ACID_DARK
        const shine = drip.green ? SLIME_GREEN_LIGHT : ACID_CORE
        if (local < DRIP_SLIDE) {
          const startY = anchors.top + drip.height * bodyHeight
          const y = Phaser.Math.Linear(
            startY,
            groundY,
            Phaser.Math.Easing.Quadratic.In(local / DRIP_SLIDE)
          )
          fore.fillStyle(fill, 0.95)
          fore.fillTriangle(x, y - r * 3.2, x - r, y, x + r, y)
          fore.fillCircle(x, y, r)
          fore.lineStyle(1, outline, 0.9)
          fore.strokeCircle(x, y, r)
          fore.fillStyle(shine, 0.95)
          fore.fillRect(x - r * 0.5, y - r * 0.6, 1.5, 1.5)
          continue
        }
        const splat = clamp01((local - DRIP_SLIDE) / SPLAT_LIFETIME)
        if (splat >= 1) continue
        const width = 7 + 8 * splat
        const height = width * GROUND_EFFECT_HEIGHT_RATIO
        fore.fillStyle(fill, 0.8 * (1 - splat))
        fore.fillEllipse(x, groundY, width, height)
        fore.lineStyle(1, outline, 0.8 * (1 - splat))
        fore.strokeEllipse(x, groundY, width, height)
      }
    }
  })
}
