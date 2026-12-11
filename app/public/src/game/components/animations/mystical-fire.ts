import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  findPokemonAt,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell
} from "./helpers"

// Timeline in ms from the cast; damage and the AP loss are applied at the cast.
const RING_TRACE_DURATION = 170
const RING_FLAME_START = 110
const RING_FLAME_STAGGER = 12
const RING_BREAK_START = 290
const RING_BREAK_DURATION = 150
const FIREBALL = [240, 460]
const IMPACT = FIREBALL[1]
const SPARKS_DURATION = 300
const SPRITE_FRAMES = 22
const SPRITE_FRAME_DURATION = 50
const DRAIN_START = 1380
const DRAIN_STAGGER = 45
const DRAIN_DURATION = 360
const DRAIN_COUNT = 5
const TRAIL_LIFETIME = 280
const DURATION = DRAIN_START + DRAIN_STAGGER * DRAIN_COUNT + DRAIN_DURATION

const RING_OFFSET = CELL_WIDTH * 0.35
const RING_RADIUS = 22
const RING_PUFFS = 12
const FIREBALL_SIZE = 11
const SPRITE_SCALE = 1.5
// The flames of the sprite start near the bottom of its 64 px frame.
const SPRITE_ORIGIN_Y = 0.9

const PINK = 0xff5fd2
const PINK_GLOW = 0xff9ae6
const MAGENTA = 0xff3fc8
const RED = 0xe0401c
const ORANGE = 0xff8a1e
const GOLD = 0xffd23f
const CORE = 0xfff4c4
const DRAIN_BLUE = 0x2f9cf0
const DRAIN_LIGHT = 0xd6f3ff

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

/** Comet-shaped fireball: a bright head with a flickering tail behind it. */
function drawFireball(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  aim: Point,
  elapsed: number
) {
  const layers = [
    { color: RED, alpha: 0.75, scale: 1 },
    { color: ORANGE, alpha: 0.95, scale: 0.76 },
    { color: GOLD, alpha: 1, scale: 0.5 },
    { color: CORE, alpha: 1, scale: 0.26 }
  ]
  for (const layer of layers) {
    graphics.fillStyle(layer.color, layer.alpha)
    for (let i = 4; i >= 0; i--) {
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

function drawDiamond(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number
) {
  if (alpha <= 0) return
  graphics.fillStyle(DRAIN_BLUE, alpha)
  graphics.fillPoints(
    [
      new Phaser.Math.Vector2(x, y - size),
      new Phaser.Math.Vector2(x + size, y),
      new Phaser.Math.Vector2(x, y + size),
      new Phaser.Math.Vector2(x - size, y)
    ],
    true
  )
  graphics.fillStyle(DRAIN_LIGHT, alpha)
  graphics.fillRect(x - size * 0.35, y - size * 0.35, size * 0.7, size * 0.7)
}

export const mysticalFireAnimation: AbilityAnimation = ({
  scene,
  ap,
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
  const dy = launchTarget.center - caster.center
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
    emitAt: Phaser.Math.Linear(FIREBALL[0] + 20, IMPACT, index / 17),
    magenta: index % 5 !== 2,
    offset: random(-5, 5),
    driftX: random(-10, 10),
    driftY: random(-14, 4),
    size: random(4, 6)
  }))
  const sparks = Array.from({ length: 8 }, (_, index) => ({
    angle: (index / 8) * Math.PI * 2 + random(-0.25, 0.25),
    reach: random(30, 44),
    length: random(8, 12),
    magenta: index % 3 === 1
  }))
  const drains = Array.from({ length: DRAIN_COUNT }, (_, index) => ({
    start: DRAIN_START + index * DRAIN_STAGGER,
    offsetX: (index - (DRAIN_COUNT - 1) / 2) * 11 + random(-3, 3),
    offsetY: random(-14, 6),
    fall: random(16, 24),
    size: random(4.5, 5.5)
  }))

  const impactSprite =
    hasTarget &&
    scene.textures.exists("abilities") &&
    scene.textures.get("abilities").has("MYSTICAL_FIRE/000.png")
      ? scene.add
          .sprite(0, 0, "abilities", `${Ability.MYSTICAL_FIRE}/000.png`)
          .setOrigin(0.5, SPRITE_ORIGIN_Y)
          .setScale(SPRITE_SCALE * Math.min(10, 1 + ap / 200))
          .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
          .setVisible(false)
      : undefined

  const fireballAt = (progress: number) => {
    const target = getPokemonAnchors(targetSprite, targetFallback)
    const eased = Phaser.Math.Easing.Sine.In(progress)
    return {
      x: Phaser.Math.Linear(ringCenter.x, target.x, eased),
      y: Phaser.Math.Linear(ringCenter.y, target.center, eased)
    }
  }

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: DURATION,
    delay,
    companions: [impactSprite],
    onUpdate: (elapsed) => {
      drawRing(elapsed)
      if (!hasTarget) return
      drawTravel(elapsed)
      drawImpact(elapsed)
      drawDrain(elapsed)
    }
  })

  const drawRing = (elapsed: number) => {
    // Pink trace, then flames along it, then embers scattering outward.
    const trace = clamp01(elapsed / RING_TRACE_DURATION)
    const traceAlpha =
      clamp01(elapsed / 40) * clamp01((RING_BREAK_START + 40 - elapsed) / 160)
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

    const breakProgress = clamp01(
      (elapsed - RING_BREAK_START) / RING_BREAK_DURATION
    )
    if (breakProgress >= 1) return
    for (const puff of puffs) {
      const grow = clamp01((elapsed - puff.start) / 90)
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

  const drawImpact = (elapsed: number) => {
    const target = getPokemonAnchors(targetSprite, targetFallback)
    if (impactSprite) {
      const frame = Math.floor((elapsed - IMPACT) / SPRITE_FRAME_DURATION)
      const playing = frame >= 0 && frame < SPRITE_FRAMES
      impactSprite.setVisible(playing)
      if (playing) {
        impactSprite.setPosition(target.x, target.y)
        impactSprite.setFrame(
          `${Ability.MYSTICAL_FIRE}/${String(frame).padStart(3, "0")}.png`
        )
      }
    }

    const burst = (elapsed - IMPACT) / SPARKS_DURATION
    if (burst < 0 || burst > 1) return
    const reach = Phaser.Math.Easing.Quadratic.Out(burst)
    for (const spark of sparks) {
      const cos = Math.cos(spark.angle)
      const sin = Math.sin(spark.angle)
      const head = 12 + spark.reach * reach
      const tail = Math.max(4, head - spark.length * (1 - burst * 0.5))
      front.lineStyle(
        3,
        spark.magenta ? MAGENTA : interpolateColor(GOLD, ORANGE, burst),
        1 - burst
      )
      front.lineBetween(
        target.x + cos * tail,
        target.center + sin * tail * 0.8,
        target.x + cos * head,
        target.center + sin * head * 0.8
      )
    }
  }

  const drawDrain = (elapsed: number) => {
    const target = getPokemonAnchors(targetSprite, targetFallback)
    for (const drain of drains) {
      const progress = (elapsed - drain.start) / DRAIN_DURATION
      if (progress < 0 || progress > 1) continue
      const alpha = clamp01(progress / 0.2) * (1 - progress)
      drawDiamond(
        front,
        target.x + drain.offsetX,
        target.center +
          drain.offsetY +
          drain.fall * Phaser.Math.Easing.Quadratic.In(progress),
        drain.size,
        alpha
      )
    }
  }
}
