import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  type DrainOrbPalette,
  drawDrainOrb,
  drawFourPointStar,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getSpriteVerticalAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage and heal are applied at the cast.
const BUBBLE_SWELL = 200
const BUBBLE_END = 400
const VINE_EXTEND = 220
const CONTACT = 280
const VINE_RETRACT_END = 460
const VINE_ROOT = 0.3
const IMPACT_DURATION = 140
const TINT_PEAK = CONTACT + 50
const TINT_END = CONTACT + 220
const DRAIN_START = 300
const ORBS_PER_TARGET = 3
const ORB_STAGGER = 40
const ORB_TRAVEL = 340
const DRAIN_END = DRAIN_START + (ORBS_PER_TARGET - 1) * ORB_STAGGER + ORB_TRAVEL
const RING_START = 600
const RING_DURATION = 260
const LEAF_START = 720
const LEAF_DURATION = 280
const LEAF_COUNT = 4
export const MEGA_DRAIN_DURATION = LEAF_START + LEAF_DURATION
const ORB_LANES = [0.2, -0.8, 0.65]
const { Clamp, Easing, FloatBetween, Linear } = Phaser.Math

// Power Whip's vine palette, without its thorns.
const VINE_OUTLINE = 0x316b00
const VINE_BODY = 0x42ad00
const VINE_LIGHT = 0x84bd5a
const IMPACT = 0xd6ff5c
const BUBBLE_FILL = 0x9dffb4
const BUBBLE_RING = 0x52e0b0
const BUBBLE_RING_LIGHT = 0xc8fff0
const TINT = 0x6dff7d
const RING_GOLD = 0xffd84a
const RING_LIGHT = 0xfff6c0
const LEAF_FILL = 0x4fc94a
const LEAF_SHADE = 0x2f8f3a
const LEAF_OUTLINE = 0x1d5e2a
const LEAF_VEIN = 0xb4f582

const ORB_PALETTE: DrainOrbPalette = {
  glow: 0x5cff8a,
  highlight: 0xeaffd0,
  mote: 0xfff07a,
  trail: 0x9dff8a,
  sparkle: 0xfff6a8,
  head: 0xb4ff8a,
  core: 0xfbfff0
}

type Body = { x: number; y: number; scale: number }

function getBody(
  pokemon: PokemonSprite | undefined,
  cell: readonly [number, number]
): Body {
  const anchors = getSpriteVerticalAnchors(pokemon?.sprite)
  if (!anchors) return { x: cell[0], y: cell[1] - 18, scale: 1 }
  return {
    x: anchors.x,
    y: anchors.center,
    scale: Clamp((anchors.center - anchors.top) / 22, 0.85, 1.3)
  }
}

type Vine = {
  start: { x: number; y: number }
  end: { x: number; y: number }
  normal: { x: number; y: number }
  length: number
  wave: number
  bow: number
  leaves: { t: number; side: number; size: number }[]
}

/** Point at `t` along a vine: a lifted arc that flattens as the whip snaps down. */
function getVinePoint(vine: Vine, t: number, lift: number) {
  const x = Linear(vine.start.x, vine.end.x, t)
  const y = Linear(vine.start.y, vine.end.y, t)
  const arc = Math.sin(Math.PI * t)
  const ripple = Math.sin(t * Math.PI * 2.5 + vine.wave) * 5 * arc * (lift / 36)
  const bend = ripple + vine.bow * lift * 0.3 * arc
  return {
    x: x + vine.normal.x * bend,
    y: y - lift * arc + vine.normal.y * bend
  }
}

function drawVine(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  vine: Vine,
  time: number
) {
  if (time >= VINE_RETRACT_END) return
  let reach: number
  let lift: number
  if (time < VINE_EXTEND) {
    const t = time / VINE_EXTEND
    reach = 0.92 * Easing.Cubic.Out(t)
    lift = 36 + 8 * Math.sin(Math.PI * t)
  } else if (time < CONTACT) {
    const t = Easing.Quadratic.In(
      (time - VINE_EXTEND) / (CONTACT - VINE_EXTEND)
    )
    reach = Linear(0.92, 1, t)
    lift = Linear(36, 6, t)
  } else {
    const t = clamp01((time - CONTACT) / (VINE_RETRACT_END - CONTACT))
    reach = 1 - Easing.Cubic.In(t)
    lift = 6 + 14 * t
  }
  if (reach <= 0.02) return
  const segments = Math.max(4, Math.ceil((vine.length * reach) / 6))
  const points = Array.from({ length: segments + 1 }, (_, i) => {
    const p = getVinePoint(vine, (reach * i) / segments, lift)
    return new Phaser.Math.Vector2(p.x, p.y)
  })
  // The root emerges from behind the bulb; the rest passes in front.
  const split = Math.min(
    segments,
    Math.max(1, Math.round((VINE_ROOT / reach) * segments))
  )
  strokeVine(back, points.slice(0, split + 1), false)
  if (split < segments) strokeVine(front, points.slice(split), true)

  // A few leaves keep the vines from reading as tentacles; they unfold as the
  // vine passes them and fold back in as it retracts.
  for (const leaf of vine.leaves) {
    const growth = clamp01((reach - leaf.t) / 0.12)
    if (growth <= 0) continue
    const at = getVinePoint(vine, leaf.t, lift)
    const ahead = getVinePoint(vine, leaf.t + 0.02, lift)
    const angle = Math.atan2(ahead.y - at.y, ahead.x - at.x) + leaf.side * 0.75
    const size = leaf.size * Easing.Back.Out(growth)
    drawLeaf(
      front,
      at.x + Math.cos(angle) * size * 0.9,
      at.y + Math.sin(angle) * size * 0.9,
      angle,
      size,
      1
    )
  }
}

function strokeVine(
  graphics: GameObjects.Graphics,
  points: Phaser.Math.Vector2[],
  tipCap: boolean
) {
  const tip = points[points.length - 1]
  for (const [width, color] of [
    [8, VINE_OUTLINE],
    [5, VINE_BODY]
  ] as const) {
    graphics.lineStyle(width, color, 1)
    graphics.strokePoints(points, false)
    graphics.fillStyle(color, 1)
    graphics.fillCircle(tip.x, tip.y, width / 2 + (tipCap ? 0.5 : 0))
  }
  graphics.lineStyle(2, VINE_LIGHT, 0.9)
  graphics.strokePoints(
    points.map((p) => new Phaser.Math.Vector2(p.x, p.y - 1.5)),
    false
  )
}

/** Green sphere around a victim, swelling until the vine strikes it, then popping. */
function drawBubble(
  graphics: GameObjects.Graphics,
  body: Body,
  time: number,
  spin: number
) {
  if (time >= BUBBLE_END) return
  const swell = Easing.Back.Out(clamp01(time / BUBBLE_SWELL))
  const pop = clamp01((time - CONTACT) / (BUBBLE_END - CONTACT))
  const radius = 24 * body.scale * (0.35 + 0.65 * swell) * (1 + 0.15 * pop)
  const alpha = clamp01(time / 60) * (1 - pop) ** 2
  const { x, y } = body

  graphics.fillStyle(BUBBLE_FILL, 0.12 * alpha)
  graphics.fillCircle(x, y, radius)
  graphics.lineStyle(2, BUBBLE_RING, 0.9 * alpha)
  graphics.strokeCircle(x, y, radius)

  // Two rotating ellipse bands give the sphere its spinning-ring look.
  const band = radius * 2 * 0.86
  const turn = spin + time / 140
  graphics.lineStyle(2, BUBBLE_RING_LIGHT, 0.7 * alpha)
  graphics.strokeEllipse(x, y, band, band * Math.abs(Math.cos(turn)))
  graphics.strokeEllipse(x, y, band * Math.abs(Math.sin(turn)), band)

  graphics.lineStyle(3, 0xffffff, 0.85 * alpha)
  graphics.beginPath()
  graphics.arc(x, y, radius * 0.72, Math.PI * 1.08, Math.PI * 1.42)
  graphics.strokePath()

  const pulse = 1 + 0.25 * Math.sin(time / 35)
  const coreGrow = clamp01(time / CONTACT)
  graphics.fillStyle(IMPACT, 0.35 * alpha)
  graphics.fillCircle(x, y, (4 + 4 * coreGrow) * pulse)
  graphics.fillStyle(0xf6ffd8, alpha)
  graphics.fillCircle(x, y, (2 + 2 * coreGrow) * pulse)
}

function drawImpact(graphics: GameObjects.Graphics, body: Body, time: number) {
  const elapsed = time - CONTACT
  if (elapsed < 0 || elapsed >= IMPACT_DURATION) return
  const progress = elapsed / IMPACT_DURATION
  const fade = 1 - progress
  const { x, y } = body
  drawFourPointStar(graphics, x, y, 8 + 8 * (1 - progress), IMPACT, fade)
  drawFourPointStar(graphics, x, y, 4 + 3 * (1 - progress), 0xffffff, fade)
  graphics.lineStyle(3, IMPACT, fade)
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3 + 0.3
    const inner = (12 + 10 * progress) * body.scale
    const outer = inner + 8 * fade + 3
    graphics.lineBetween(
      x + Math.cos(angle) * inner,
      y + Math.sin(angle) * inner * 0.8,
      x + Math.cos(angle) * outer,
      y + Math.sin(angle) * outer * 0.8
    )
  }
}

function drawGoldenRing(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  body: Body,
  time: number
) {
  const elapsed = time - RING_START
  if (elapsed < 0 || elapsed >= RING_DURATION) return
  const progress = elapsed / RING_DURATION
  const close = Easing.Cubic.Out(clamp01(progress / 0.6))
  const fade = 1 - clamp01((progress - 0.6) / 0.4)
  const width = 30 * body.scale * (1.6 - 0.65 * close)
  const height = width * GROUND_EFFECT_HEIGHT_RATIO
  const y = body.y + 6 * body.scale
  // The far half of the ring passes behind the caster, the near half in front.
  for (const [layer, start, end] of [
    [back, Math.PI, Math.PI * 2],
    [front, 0, Math.PI]
  ] as const) {
    const points: Phaser.Math.Vector2[] = []
    for (let i = 0; i <= 16; i++) {
      const angle = Linear(start, end, i / 16)
      points.push(
        new Phaser.Math.Vector2(
          body.x + Math.cos(angle) * width,
          y + Math.sin(angle) * height
        )
      )
    }
    layer.lineStyle(5, RING_GOLD, 0.95 * fade)
    layer.strokePoints(points, false)
    layer.lineStyle(2, RING_LIGHT, fade)
    layer.strokePoints(points, false)
  }
}

function drawLeaf(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  size: number,
  alpha: number
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const point = (u: number, v: number) =>
    new Phaser.Math.Vector2(
      x + (u * cos - v * sin) * size,
      y + (u * sin + v * cos) * size
    )
  const outline: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= 8; i++) {
    const u = -1 + (2 * i) / 8
    outline.push(point(u, -0.42 * (1 - u * u)))
  }
  for (let i = 7; i > 0; i--) {
    const u = -1 + (2 * i) / 8
    outline.push(point(u, 0.42 * (1 - u * u)))
  }
  graphics.fillStyle(LEAF_FILL, alpha)
  graphics.fillPoints(outline, true)
  graphics.fillStyle(LEAF_SHADE, alpha)
  graphics.fillPoints(outline.slice(8).concat(outline[0]), true)
  graphics.lineStyle(1.5, LEAF_OUTLINE, alpha * alpha)
  graphics.strokePoints(outline, true)
  graphics.lineStyle(1.5, LEAF_VEIN, alpha)
  const a = point(-0.8, 0)
  const b = point(0.8, 0)
  graphics.lineBetween(a.x, a.y, b.x, b.y)
}

export const megaDrainAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  data,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return

  // Replays without a payload (Magic Bounce) fall back to the aimed cell.
  const cells = Array.isArray(data?.targets)
    ? getImpactCells(data)
    : isBoardCell(targetX, targetY)
      ? [{ x: targetX, y: targetY }]
      : []
  const victims = cells.filter(
    (cell) => cell.x !== positionX || cell.y !== positionY
  )
  if (victims.length === 0) return

  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const casterBody = getBody(
    casterSprite,
    transformEntityCoordinates(positionX, positionY, flip)
  )
  const hasHeal =
    typeof data?.healReceived === "number" &&
    Number.isFinite(data.healReceived) &&
    data.healReceived > 0
  const duration = hasHeal ? MEGA_DRAIN_DURATION : DRAIN_END + 20

  const targets = victims.map((cell, index) => {
    const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const body = getBody(
      sprite,
      transformEntityCoordinates(cell.x, cell.y, flip)
    )
    const dx = casterBody.x - body.x
    const dy = casterBody.y - body.y
    const distance = Math.max(1, Math.hypot(dx, dy))
    const normalX = -dy / distance
    const normalY = dx / distance
    const orbs = Array.from({ length: ORBS_PER_TARGET }, (_, index) => {
      const bend =
        ORB_LANES[index] * Math.min(36, distance * 0.35) + FloatBetween(-5, 5)
      const start = {
        x: body.x + FloatBetween(-8, 8),
        y: body.y + FloatBetween(-6, 6)
      }
      return {
        start: DRAIN_START + index * ORB_STAGGER + FloatBetween(0, 20),
        sparkle: index !== 1,
        motes: Array.from({ length: 4 }, (_, mote) => ({
          offset: 0.05 + mote * 0.08 + FloatBetween(0, 0.03),
          side: mote % 2 ? 1 : -1
        })),
        curve: {
          start,
          control: {
            x: (start.x + casterBody.x) / 2 + normalX * bend,
            y: (start.y + casterBody.y) / 2 + normalY * bend - 10
          },
          end: casterBody
        }
      }
    })
    // Vines leave from beside the bulb on the victim's side.
    const side = Math.abs(dx) > 4 ? -Math.sign(dx) : index % 2 ? 1 : -1
    const vineStart = {
      x: casterBody.x + side * 10 * casterBody.scale,
      y: casterBody.y - 4 * casterBody.scale
    }
    const vineDx = body.x - vineStart.x
    const vineDy = body.y - vineStart.y
    const vineLength = Math.max(1, Math.hypot(vineDx, vineDy))
    const vine: Vine = {
      start: vineStart,
      end: body,
      normal: { x: -vineDy / vineLength, y: vineDx / vineLength },
      length: vineLength,
      wave: FloatBetween(0, Math.PI * 2),
      bow: index % 2 ? 1 : -1,
      leaves: [0.42, 0.7].map((t, leaf) => ({
        t: t + FloatBetween(-0.05, 0.05),
        side: (leaf % 2 ? 1 : -1) * (index % 2 ? 1 : -1),
        size: FloatBetween(9.5, 11)
      }))
    }
    return {
      sprite,
      body,
      orbs,
      vine,
      spin: FloatBetween(0, Math.PI),
      overlay: addPokemonTintOverlay(scene, sprite, TINT)
    }
  })

  const leaves = Array.from({ length: LEAF_COUNT }, (_, index) => {
    const angle =
      -Math.PI / 2 +
      (index - (LEAF_COUNT - 1) / 2) * 0.85 +
      FloatBetween(-0.15, 0.15)
    return {
      angle,
      distance: FloatBetween(46, 56) * casterBody.scale,
      spin: FloatBetween(2.5, 4) * (index % 2 ? 1 : -1),
      size: FloatBetween(11, 13)
    }
  })

  const [back, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration,
    delay,
    companions: targets.map((target) => target.overlay),
    onUpdate: (time) => {
      const tint =
        time < TINT_PEAK
          ? 0.45 * clamp01((time - CONTACT) / (TINT_PEAK - CONTACT))
          : 0.45 * (1 - clamp01((time - TINT_PEAK) / (TINT_END - TINT_PEAK)))
      for (const target of targets) {
        syncPokemonTintOverlay(
          target.overlay,
          target.sprite?.sprite,
          tint * (target.sprite?.sprite.alpha ?? 1)
        )
        drawBubble(front, target.body, time, target.spin)
        drawVine(back, front, target.vine, time)
        drawImpact(front, target.body, time)
        for (const orb of target.orbs) {
          const progress = (time - orb.start) / ORB_TRAVEL
          if (progress <= 0 || progress >= 1) continue
          drawDrainOrb(
            front,
            orb.curve,
            progress,
            orb.sparkle,
            orb.motes,
            ORB_PALETTE
          )
        }
      }

      if (!hasHeal) return
      drawGoldenRing(back, front, casterBody, time)
      const leafTime = time - LEAF_START
      if (leafTime < 0) return
      const progress = clamp01(leafTime / LEAF_DURATION)
      const burst = Easing.Cubic.Out(progress)
      const alpha = 1 - clamp01((progress - 0.55) / 0.45)
      for (const leaf of leaves) {
        const distance = leaf.distance * (0.25 + 0.75 * burst)
        drawLeaf(
          front,
          casterBody.x + Math.cos(leaf.angle) * distance,
          casterBody.y + Math.sin(leaf.angle) * distance * 0.8 + 10 * progress,
          leaf.angle + leaf.spin * progress,
          leaf.size,
          alpha
        )
      }
    }
  })
}
