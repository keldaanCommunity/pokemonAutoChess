import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  findPokemonAt,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage and the AP loss are applied at the cast.
const RING_TRACE_DURATION = 110
const RING_FLAME_START = 70
const RING_FLAME_STAGGER = 8
const RING_FLAME_GROW = 60
const RING_BREAK_START = 200
const RING_BREAK_DURATION = 130
const FIREBALL = [150, 300]
const IMPACT = FIREBALL[1]
const FLASH_DURATION = 160
const EXPLOSION_DURATION = 160
const SPARKS_DURATION = 300
const STAR_SPRAY_DURATION = 350
const IMPACT_TINT_PEAK = IMPACT + 60
const IMPACT_TINT_END = IMPACT + 280
const IMPACT_TINT_ALPHA = 0.5
const BURN_FLAMES = 12
const BURN_START = IMPACT + 60
const BURN_SPREAD = 340
const BURN_LIFETIME = 300
const WAND_GLOW_FADE = 80
const TRAIL_LIFETIME = 280
const DURATION = BURN_START + BURN_SPREAD + 30 + BURN_LIFETIME

const RING_OFFSET = CELL_WIDTH * 0.35
const RING_RADIUS = 22
const RING_PUFFS = 12
const FIREBALL_SIZE = 11
const BURN_HALF_WIDTH = 15

const PINK = 0xff5fd2
const PINK_GLOW = 0xff9ae6
const MAGENTA = 0xff3fc8
const RED = 0xe0401c
const ORANGE = 0xff8a1e
const GOLD = 0xffd23f
const CORE = 0xfff4c4

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/** Ring seen at an angle: its flattened axis follows the aim direction. */
function getRingPoint(
  center: Point,
  aim: Point,
  squash: number,
  radius: number,
  angle: number
): Point {
  const across = Math.cos(angle) * radius
  const along = Math.sin(angle) * radius * squash
  return {
    x: center.x - aim.y * across + aim.x * along,
    y: center.y + aim.x * across + aim.y * along
  }
}

function drawFlamePuff(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number
) {
  if (size <= 0 || alpha <= 0) return
  graphics.fillStyle(RED, 0.8 * alpha)
  graphics.fillCircle(x, y, size)
  graphics.fillStyle(ORANGE, alpha)
  graphics.fillCircle(x, y - size * 0.12, size * 0.74)
  graphics.fillStyle(GOLD, alpha)
  graphics.fillCircle(x, y - size * 0.2, size * 0.46)
  graphics.fillStyle(CORE, alpha)
  graphics.fillCircle(x, y - size * 0.24, size * 0.2)
}

/** Upward flame tongue: a round base and a pointed, swaying tip. */
function drawFlameTongue(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  sway: number,
  alpha: number
) {
  if (size <= 0.5 || alpha <= 0) return
  const layers = [
    { color: RED, alpha: 0.85, scale: 1 },
    { color: ORANGE, alpha: 0.95, scale: 0.72 },
    { color: GOLD, alpha: 1, scale: 0.44 }
  ]
  for (const layer of layers) {
    const s = size * layer.scale
    graphics.fillStyle(layer.color, layer.alpha * alpha)
    graphics.fillCircle(x, y - s * 0.3, s)
    graphics.fillTriangle(
      x - s * 0.9,
      y - s * 0.5,
      x + s * 0.9,
      y - s * 0.5,
      x + sway * layer.scale,
      y - s * 2.6
    )
  }
}

/** Comet-shaped fireball: a bright head with a flickering tail behind it. */
function drawFireball(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  aim: Point,
  elapsed: number
) {
  // The outer layers shift toward magenta along the tail; the head stays fiery.
  const layers = [
    { color: RED, tail: MAGENTA, tailMix: 1, alpha: 0.75, scale: 1 },
    { color: ORANGE, tail: PINK, tailMix: 1, alpha: 0.95, scale: 0.76 },
    { color: GOLD, tail: PINK_GLOW, tailMix: 0.7, alpha: 1, scale: 0.5 },
    { color: CORE, tail: CORE, tailMix: 0, alpha: 1, scale: 0.26 }
  ]
  for (const layer of layers) {
    for (let i = 4; i >= 0; i--) {
      graphics.fillStyle(
        interpolateColor(layer.color, layer.tail, (i / 4) * layer.tailMix),
        layer.alpha
      )
      const back = i * FIREBALL_SIZE * 0.55
      const wobble = Math.sin(elapsed * 0.05 + i * 1.7) * i * 1.1
      const size = FIREBALL_SIZE * layer.scale * (1 - i * 0.17)
      if (size <= 0.5) continue
      graphics.fillCircle(
        x - aim.x * back - aim.y * wobble,
        y - aim.y * back + aim.x * wobble,
        size
      )
    }
  }
}

export const mysticalFireAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0
}) => {
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterFallback = { x: casterCell[0], y: casterCell[1] }
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : casterCell
  const targetFallback = { x: targetCell[0], y: targetCell[1] }
  const targetSprite = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined

  // The ring and the fireball keep the launch geometry captured at the cast.
  const caster = getPokemonAnchors(casterSprite, casterFallback)
  const launchTarget = getPokemonAnchors(targetSprite, targetFallback)
  const dx = launchTarget.x - caster.x
  const dy = launchTarget.y - caster.center
  const distance = Math.hypot(dx, dy)
  const aim =
    hasTarget && distance > 1
      ? { x: dx / distance, y: dy / distance }
      : { x: flip ? -1 : 1, y: 0 }
  const ringCenter = {
    x: caster.x + aim.x * RING_OFFSET,
    y: caster.center + aim.y * RING_OFFSET
  }
  const ringSquash = Phaser.Math.Linear(0.42, 0.8, Math.abs(aim.y))

  const startAngle = random(0, Math.PI * 2)
  const puffs = Array.from({ length: RING_PUFFS }, (_, index) => ({
    angle: startAngle + (index / RING_PUFFS) * Math.PI * 2,
    start: RING_FLAME_START + index * RING_FLAME_STAGGER,
    size: random(4.5, 6.5),
    phase: random(0, Math.PI * 2),
    drift: random(10, 18)
  }))
  const trail = Array.from({ length: 18 }, (_, index) => ({
    emitAt: Phaser.Math.Linear(FIREBALL[0] + 15, IMPACT, index / 17),
    magenta: index % 5 !== 2,
    offset: random(-5, 5),
    driftX: random(-10, 10),
    driftY: random(-14, 4),
    size: random(4, 6)
  }))
  const explosion = Array.from({ length: 10 }, (_, index) => ({
    angle: (index / 10) * Math.PI * 2 + random(-0.3, 0.3),
    reach: random(14, 22),
    size: random(7, 9),
    start: IMPACT + random(0, 30),
    rise: random(6, 12)
  }))
  const starSpray = Array.from({ length: 6 }, (_, index) => ({
    angle: (index / 6) * Math.PI * 2 + random(-0.3, 0.3),
    reach: random(28, 40),
    swirl: random(0.9, 1.4),
    size: random(5, 6.5)
  }))
  const sparks = Array.from({ length: 10 }, (_, index) => ({
    angle: (index / 10) * Math.PI * 2 + random(-0.25, 0.25),
    reach: random(36, 50),
    length: random(9, 13),
    magenta: index % 3 === 1
  }))
  const burnFlames = Array.from({ length: BURN_FLAMES }, (_, index) => ({
    start: BURN_START + (index / BURN_FLAMES) * BURN_SPREAD + random(0, 30),
    offsetX: (index % 2 === 0 ? 1 : -1) * random(0.1, 1),
    height: random(0, 0.75),
    size: random(6, 8),
    rise: random(10, 16),
    sway: random(-5, 5),
    ember: index % 3 === 0
  }))

  const tintOverlay = hasTarget
    ? addPokemonTintOverlay(scene, targetSprite, ORANGE)
    : undefined

  const fireballAt = (progress: number) => {
    const target = getPokemonAnchors(targetSprite, targetFallback)
    const eased = Phaser.Math.Easing.Sine.In(progress)
    return {
      x: Phaser.Math.Linear(ringCenter.x, target.x, eased),
      y: Phaser.Math.Linear(ringCenter.y, target.y, eased)
    }
  }

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: DURATION,
    delay,
    companions: [tintOverlay],
    onUpdate: (elapsed) => {
      drawRing(elapsed)
      if (!hasTarget) return
      const target = getPokemonAnchors(targetSprite, targetFallback)
      drawTravel(elapsed)
      drawBurn(elapsed, target)
      drawImpact(elapsed, target)
    }
  })

  const drawRing = (elapsed: number) => {
    // Pink trace, then flames along it, then embers scattering outward.
    const trace = clamp01(elapsed / RING_TRACE_DURATION)
    const traceAlpha =
      clamp01(elapsed / 40) * clamp01((RING_BREAK_START + 30 - elapsed) / 120)
    if (trace > 0 && traceAlpha > 0) {
      const points: Phaser.Math.Vector2[] = []
      const steps = Math.ceil(36 * trace)
      for (let i = 0; i <= steps; i++) {
        const angle = startAngle + (i / 36) * Math.PI * 2
        const point = getRingPoint(
          ringCenter,
          aim,
          ringSquash,
          RING_RADIUS,
          angle
        )
        points.push(new Phaser.Math.Vector2(point.x, point.y))
      }
      if (points.length > 1) {
        back.lineStyle(6, PINK_GLOW, 0.35 * traceAlpha)
        back.strokePoints(points)
        front.lineStyle(2.5, PINK, traceAlpha)
        front.strokePoints(points)
      }
    }

    // Glowing wand tip leading the trace.
    const glow =
      clamp01(elapsed / 30) *
      clamp01((RING_TRACE_DURATION + WAND_GLOW_FADE - elapsed) / WAND_GLOW_FADE)
    if (glow > 0) {
      const tip = getRingPoint(
        ringCenter,
        aim,
        ringSquash,
        RING_RADIUS,
        startAngle + trace * Math.PI * 2
      )
      front.fillStyle(PINK_GLOW, 0.45 * glow)
      front.fillCircle(tip.x, tip.y, 7)
      front.fillStyle(PINK, glow)
      front.fillCircle(tip.x, tip.y, 4)
      front.fillStyle(CORE, glow)
      front.fillCircle(tip.x, tip.y, 2)
    }

    const breakProgress = clamp01(
      (elapsed - RING_BREAK_START) / RING_BREAK_DURATION
    )
    if (breakProgress >= 1) return
    for (const puff of puffs) {
      const grow = clamp01((elapsed - puff.start) / RING_FLAME_GROW)
      if (grow <= 0) continue
      const flicker = 1 + 0.18 * Math.sin(elapsed * 0.045 + puff.phase)
      const radius = RING_RADIUS + puff.drift * breakProgress
      const point = getRingPoint(
        ringCenter,
        aim,
        ringSquash,
        radius,
        puff.angle
      )
      const size = puff.size * grow * flicker * (1 - breakProgress * 0.75)
      drawFlamePuff(
        front,
        point.x,
        point.y - breakProgress * 6,
        size,
        1 - breakProgress
      )
    }
  }

  const drawTravel = (elapsed: number) => {
    for (const spark of trail) {
      const age = (elapsed - spark.emitAt) / TRAIL_LIFETIME
      if (age < 0 || age > 1) continue
      const origin = fireballAt(
        clamp01((spark.emitAt - FIREBALL[0]) / (IMPACT - FIREBALL[0]))
      )
      const x = origin.x - aim.y * spark.offset + spark.driftX * age
      const y = origin.y + aim.x * spark.offset + spark.driftY * age
      const alpha = 1 - age
      if (spark.magenta) {
        drawFourPointStar(
          front,
          x,
          y,
          spark.size * (1 - age * 0.4),
          MAGENTA,
          alpha
        )
        drawFourPointStar(front, x, y, spark.size * 0.4, CORE, alpha)
      } else {
        front.fillStyle(GOLD, alpha)
        front.fillCircle(x, y, spark.size * 0.5)
      }
    }

    const flight = (elapsed - FIREBALL[0]) / (IMPACT - FIREBALL[0])
    if (flight < 0 || flight >= 1) return
    const head = fireballAt(flight)
    drawFireball(front, head.x, head.y, aim, elapsed)
  }

  const drawImpact = (elapsed: number, target: Point) => {
    syncPokemonTintOverlay(
      tintOverlay,
      targetSprite?.sprite,
      IMPACT_TINT_ALPHA *
        clamp01((elapsed - IMPACT) / (IMPACT_TINT_PEAK - IMPACT)) *
        clamp01(
          (IMPACT_TINT_END - elapsed) / (IMPACT_TINT_END - IMPACT_TINT_PEAK)
        )
    )

    // Fire cloud bursting out of the contact point, then rising away.
    for (const puff of explosion) {
      const age = (elapsed - puff.start) / EXPLOSION_DURATION
      if (age < 0 || age > 1) continue
      const reach = puff.reach * Phaser.Math.Easing.Quadratic.Out(age)
      const size =
        puff.size * Math.min(1, age * 4) * (1 - Math.max(0, age - 0.5))
      drawFlamePuff(
        front,
        target.x + Math.cos(puff.angle) * reach,
        target.y + Math.sin(puff.angle) * reach * 0.8 - puff.rise * age,
        size,
        1 - age * age
      )
    }

    const flash = (elapsed - IMPACT) / FLASH_DURATION
    if (flash >= 0 && flash < 1) {
      const radius = Phaser.Math.Linear(16, 26, flash)
      // A translucent halo over the ground turns muddy: keep it brief.
      front.fillStyle(GOLD, 0.6 * (1 - flash) ** 3)
      front.fillCircle(target.x, target.y, radius)
      front.fillStyle(CORE, 1 - flash)
      front.fillCircle(target.x, target.y, radius * 0.55)
    }

    // Magenta stars spiraling out past the fire cloud.
    const spray = (elapsed - IMPACT) / STAR_SPRAY_DURATION
    if (spray >= 0 && spray < 1) {
      const reach = Phaser.Math.Easing.Quadratic.Out(spray)
      const alpha = clamp01((1 - spray) / 0.4)
      for (const star of starSpray) {
        const angle = star.angle + star.swirl * spray
        const distance = 10 + star.reach * reach
        const x = target.x + Math.cos(angle) * distance
        const y = target.y + Math.sin(angle) * distance * 0.8 - 6 * spray
        const size = star.size * (1 - spray * 0.4)
        drawFourPointStar(front, x, y, size, MAGENTA, alpha)
        drawFourPointStar(front, x, y, size * 0.4, CORE, alpha)
      }
    }

    const burst = (elapsed - IMPACT) / SPARKS_DURATION
    if (burst < 0 || burst > 1) return
    const reach = Phaser.Math.Easing.Quadratic.Out(burst)
    for (const spark of sparks) {
      const cos = Math.cos(spark.angle)
      const sin = Math.sin(spark.angle)
      const head = 16 + spark.reach * reach
      const tail = Math.max(6, head - spark.length * (1 - burst * 0.5))
      front.lineStyle(
        3,
        spark.magenta ? MAGENTA : interpolateColor(GOLD, ORANGE, burst),
        clamp01((1 - burst) / 0.4)
      )
      front.lineBetween(
        target.x + cos * tail,
        target.y + sin * tail * 0.8,
        target.x + cos * head,
        target.y + sin * head * 0.8
      )
    }
  }

  const drawBurn = (
    elapsed: number,
    target: { x: number; y: number; top: number }
  ) => {
    // Flames wrapping the target's body, rising and dying out.
    for (const flame of burnFlames) {
      const age = (elapsed - flame.start) / BURN_LIFETIME
      if (age < 0 || age > 1) continue
      const x = target.x + flame.offsetX * BURN_HALF_WIDTH
      const y =
        Phaser.Math.Linear(target.y, target.top, flame.height) -
        flame.rise * age
      const size = flame.size * Math.sin(Math.PI * (0.15 + 0.85 * age))
      if (flame.ember) {
        drawFourPointStar(front, x, y - 8, 3.5 * (1 - age), MAGENTA, 1 - age)
      }
      drawFlameTongue(front, x, y, size, flame.sway, 1 - age * age)
    }
  }
}
