import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawFourPointStar,
  getQuadraticBezierPoint,
  getSpriteVerticalAnchors,
  isBoardCell
} from "./helpers"

const BITE = 200
const BITE_FLASH = 200
const JAW_FADE_START = 380
const JAW_FADE_END = 520
const DRAIN_START = 420
const ORB_COUNT = 7
// Alternating sides keep consecutive orbs on visibly separate curves.
const ORB_LANES = [0.15, -0.9, 0.75, -0.45, 1, -0.7, 0.4]
const ORB_STAGGER = 30
const ORB_TRAVEL = 300
const DRAIN_END = DRAIN_START + (ORB_COUNT - 1) * ORB_STAGGER + ORB_TRAVEL
const HEAL_START = 760
const HEAL_DURATION = 400
const JAW_HALF_WIDTH = 32
const { Clamp, Linear, FloatBetween } = Phaser.Math
const { Easing } = Phaser.Math

const FANG_FILL = 0xf5f7fc
const FANG_SHADE = 0xcbd2e1
const FANG_OUTLINE = 0x6f768c

/** Draws a jaw with its teeth pointing down (+y); canine tips reach y = 12. */
function drawJaw(graphics: GameObjects.Graphics) {
  const w = JAW_HALF_WIDTH
  const gumTop = (u: number) => -14 - 6 * (1 - u * u)
  const gumBottom = (u: number) => -6 - 5 * (1 - u * u)

  const teeth: Phaser.Math.Vector2[][] = []
  const shades: Phaser.Math.Vector2[][] = []
  for (const side of [-1, 1]) {
    const cx = side * (w - 7)
    teeth.push(
      new Phaser.Curves.Path(cx + 7 * side, -9)
        .quadraticBezierTo(cx - side, 12, cx + 6 * side, 5)
        .quadraticBezierTo(cx - 6 * side, -7, cx - 2 * side, 1)
        .closePath()
        .getPoints(24)
    )
    shades.push(
      new Phaser.Curves.Path(cx - 6 * side, -7)
        .quadraticBezierTo(cx - side, 12, cx - 2 * side, 1)
        .lineTo(cx + side, -7)
        .closePath()
        .getPoints(16)
    )
    const ix = side * w * 0.3
    const point = (x: number, y: number) => new Phaser.Math.Vector2(x, y)
    teeth.push([point(ix - 4.5, -12), point(ix + 4.5, -12), point(ix, 1)])
    shades.push([
      point(ix - side * 0.5, -12),
      point(ix + side * 4, -12),
      point(ix, 1)
    ])
  }

  teeth.forEach((tooth, index) => {
    graphics.fillStyle(FANG_FILL, 1)
    graphics.fillPoints(tooth, true)
    graphics.fillStyle(FANG_SHADE, 1)
    graphics.fillPoints(shades[index], true)
    graphics.lineStyle(1.5, FANG_OUTLINE, 0.9)
    graphics.strokePoints(tooth, true)
  })

  const gum: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= 16; i++) {
    const u = -1 + (2 * i) / 16
    gum.push(new Phaser.Math.Vector2(u * w, gumTop(u)))
  }
  for (let i = 16; i >= 0; i--) {
    const u = -1 + (2 * i) / 16
    gum.push(new Phaser.Math.Vector2(u * w, gumBottom(u)))
  }
  graphics.fillStyle(FANG_FILL, 1)
  graphics.fillPoints(gum, true)
  graphics.fillStyle(FANG_SHADE, 1)
  graphics.fillPoints(
    gum
      .slice(17)
      .map((p) => new Phaser.Math.Vector2(p.x, p.y - 2.5))
      .concat(gum.slice(17).reverse()),
    true
  )
  graphics.lineStyle(1.5, FANG_OUTLINE, 0.9)
  graphics.strokePoints(gum, true)

  const highlight: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= 10; i++) {
    const u = -0.7 + (1.4 * i) / 10
    highlight.push(new Phaser.Math.Vector2(u * w, gumTop(u) + 3))
  }
  graphics.lineStyle(2, 0xffffff, 0.95)
  graphics.strokePoints(highlight, false)
}

function drawBiteFlash(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  spread: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= BITE_FLASH) return
  const progress = elapsed / BITE_FLASH
  const fade = (1 - progress) ** 1.3
  const streakFade = 1 - Clamp(progress / 0.55, 0, 1)
  const starSize = 1 - Easing.Cubic.In(Clamp((progress - 0.4) / 0.6, 0, 1))
  for (const side of [-1, 1]) {
    const sx = x + side * spread
    const sy = y + 1
    graphics.lineStyle(2, 0xfff1a0, streakFade)
    for (let i = 0; streakFade > 0 && i < 5; i++) {
      const angle = side > 0 ? -1.1 + i * 0.55 : Math.PI + 1.1 - i * 0.55
      const inner = 9 + progress * 8
      const outer = inner + 7 + (1 - progress) * 5
      graphics.lineBetween(
        sx + Math.cos(angle) * inner,
        sy + Math.sin(angle) * inner,
        sx + Math.cos(angle) * outer,
        sy + Math.sin(angle) * outer
      )
    }
    drawFourPointStar(
      graphics,
      sx,
      sy,
      (10 + progress * 7) * starSize,
      0xffe25c,
      1
    )
    drawFourPointStar(
      graphics,
      sx,
      sy,
      (5 + progress * 3) * starSize,
      0xfffbe6,
      1
    )
  }
  graphics.fillStyle(0xfffbe0, fade * 0.7)
  graphics.fillCircle(x, y + 1, 7 * (1 - progress) + 2)
}

function drawDrainOrb(
  graphics: GameObjects.Graphics,
  curve: Parameters<typeof getQuadraticBezierPoint>[0],
  progress: number,
  sparkle: boolean,
  motes: readonly { offset: number; side: number }[]
) {
  const tail = Math.max(0, progress - 0.32)
  const stream: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= 8; i++) {
    const p = getQuadraticBezierPoint(
      curve,
      Easing.Sine.InOut(Linear(tail, progress, i / 8))
    )
    stream.push(new Phaser.Math.Vector2(p.x, p.y))
  }
  const streamFade = 1 - Clamp((progress - 0.8) / 0.2, 0, 1)
  // Tapered glow: thin and faint at the tail, wider and brighter near the head.
  for (let i = 1; i < stream.length; i++) {
    const k = i / (stream.length - 1)
    const a = stream[i - 1]
    const b = stream[i]
    graphics.lineStyle(1 + k * 6, 0x4dffa6, (0.04 + k * 0.22) * streamFade)
    graphics.lineBetween(a.x, a.y, b.x, b.y)
    if (k > 0.5) {
      graphics.lineStyle(
        1 + (k - 0.5) * 3,
        0xd8fff0,
        (k - 0.5) * 0.9 * streamFade
      )
      graphics.lineBetween(a.x, a.y, b.x, b.y)
    }
  }
  const head = getQuadraticBezierPoint(curve, Easing.Sine.InOut(progress))
  const before = getQuadraticBezierPoint(
    curve,
    Easing.Sine.InOut(Math.max(0, progress - 0.02))
  )
  const dirX = head.x - before.x
  const dirY = head.y - before.y
  const length = Math.hypot(dirX, dirY) || 1
  for (const mote of motes) {
    const t = progress - mote.offset
    if (t <= 0) continue
    const p = getQuadraticBezierPoint(curve, Easing.Sine.InOut(t))
    const drift = mote.side * (2 + mote.offset * 30)
    graphics.fillStyle(0xc8ffe4, 0.9 * (1 - mote.offset / 0.4) * streamFade)
    graphics.fillCircle(
      p.x - (dirY / length) * drift,
      p.y + (dirX / length) * drift,
      1.6
    )
  }
  for (let i = 3; i >= 1; i--) {
    const t = progress - i * 0.07
    if (t <= 0) continue
    const p = getQuadraticBezierPoint(curve, Easing.Sine.InOut(t))
    graphics.fillStyle(0x7dffc0, 0.32 * (1 - i / 4))
    graphics.fillCircle(p.x, p.y, 4.5 - i)
  }
  if (sparkle && progress > 0.14) {
    const p = getQuadraticBezierPoint(curve, Easing.Sine.InOut(progress - 0.14))
    drawFourPointStar(graphics, p.x, p.y, 3.5, 0xe2fff0, 0.85)
  }
  const arrival = 1 - Clamp((progress - 0.85) / 0.15, 0, 1)
  graphics.fillStyle(0x4dffa6, 0.3 * arrival)
  graphics.fillCircle(head.x, head.y, 8)
  graphics.fillStyle(0x8affc9, 0.95 * arrival)
  graphics.fillCircle(head.x, head.y, 4.5)
  graphics.fillStyle(0xf3fff8, arrival)
  graphics.fillCircle(head.x, head.y, 2)
}

function drawHealGlow(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  body: { x: number; y: number },
  scale: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= HEAL_DURATION) return
  const progress = elapsed / HEAL_DURATION
  const swell = Easing.Sine.Out(Clamp(progress / 0.3, 0, 1))
  const fade = progress < 0.45 ? 1 : 1 - (progress - 0.45) / 0.55
  const radius = 24 * scale * (0.75 + 0.35 * swell)

  // Many faint stacked ellipses behind the sprite approximate a soft falloff.
  for (let i = 0; i < 7; i++) {
    const k = 1 - i / 7
    back.fillStyle(i < 2 ? 0xa8ffd0 : 0x4dffa0, 0.06 * fade)
    back.fillEllipse(body.x, body.y, radius * 2 * k, radius * 2.3 * k)
  }
  front.fillStyle(0x9dffc9, 0.1 * fade)
  front.fillEllipse(body.x, body.y, radius * 1.3, radius * 1.5)

  const burst = Easing.Cubic.Out(Clamp(progress / 0.7, 0, 1))
  for (let i = 0; i < 9; i++) {
    const angle = -Math.PI * (0.05 + (0.9 * i) / 8) + (i % 2 ? 0.12 : -0.08)
    const distance = radius * (0.3 + 1.1 * burst) * (i % 3 === 0 ? 1.15 : 0.9)
    const x = body.x + Math.cos(angle) * distance
    const y = body.y + Math.sin(angle) * distance * 0.85
    const tail = distance * 0.55
    front.lineStyle(1.5, 0xb8ffd9, 0.55 * fade)
    front.lineBetween(
      body.x + Math.cos(angle) * tail,
      body.y + Math.sin(angle) * tail * 0.85,
      x,
      y
    )
    drawFourPointStar(
      front,
      x,
      y,
      (i % 3 === 0 ? 5.5 : 3.5) * (1 - progress * 0.4),
      i % 2 ? 0x9dffc9 : 0xffffff,
      fade
    )
  }
}

export const leechLifeAnimation: AbilityAnimation = ({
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
  if (
    !isBoardCell(positionX, positionY) ||
    !isBoardCell(targetX, targetY) ||
    (positionX === targetX && positionY === targetY)
  )
    return

  const findSprite = (x: number, y: number) =>
    pokemonsOnBoard.find(
      (pokemon) =>
        pokemon.active && pokemon.positionX === x && pokemon.positionY === y
    )
  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetCellX, targetCellY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
  const casterSprite = findSprite(positionX, positionY)
  const targetSprite = findSprite(targetX, targetY)
  const casterAnchors = getSpriteVerticalAnchors(casterSprite?.sprite)
  const targetAnchors = getSpriteVerticalAnchors(targetSprite?.sprite)
  const casterBody = casterAnchors
    ? { x: casterAnchors.x, y: casterAnchors.center }
    : { x: casterCellX, y: casterCellY - 18 }
  const targetBody = targetAnchors
    ? { x: targetAnchors.x, y: targetAnchors.center }
    : { x: targetCellX, y: targetCellY - 18 }
  const targetScale = targetAnchors
    ? Clamp((targetAnchors.center - targetAnchors.top) / 22, 0.85, 1.3)
    : 1
  const casterScale = casterAnchors
    ? Clamp((casterAnchors.center - casterAnchors.top) / 22, 0.85, 1.3)
    : 1
  const hasHeal =
    typeof data?.healReceived === "number" &&
    Number.isFinite(data.healReceived) &&
    data.healReceived > 0
  const duration = hasHeal ? HEAL_START + HEAL_DURATION : DRAIN_END + 20

  const dx = casterBody.x - targetBody.x
  const dy = casterBody.y - targetBody.y
  const distance = Math.max(1, Math.hypot(dx, dy))
  const normalX = -dy / distance
  const normalY = dx / distance
  const orbs = Array.from({ length: ORB_COUNT }, (_, index) => {
    const lane = ORB_LANES[index % ORB_LANES.length]
    const bend = lane * Math.min(42, distance * 0.3) + FloatBetween(-6, 6)
    const start = {
      x: targetBody.x + FloatBetween(-10, 10),
      y: targetBody.y + FloatBetween(-8, 8)
    }
    return {
      start: index * ORB_STAGGER,
      sparkle: index % 2 === 0,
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

  const back = scene.add.graphics().setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const front = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const upperJaw = scene.add
    .graphics()
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
    .setAlpha(0)
  const lowerJaw = scene.add
    .graphics()
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
    .setAlpha(0)
  drawJaw(upperJaw)
  drawJaw(lowerJaw)
  scene.abilitiesVfxGroup?.add(front)

  const tween = scene.tweens.addCounter({
    from: 0,
    to: duration,
    duration,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!front.active) return
      const time = counter.getValue() ?? 0
      back.clear()
      front.clear()

      if (time < JAW_FADE_END) {
        let open: number
        if (time < 90) open = 24 + 4 * Easing.Sine.Out(time / 90)
        else if (time < BITE)
          open = 28 * (1 - Easing.Cubic.In((time - 90) / (BITE - 90)))
        else open = 4 * Math.sin(Math.PI * Clamp((time - BITE) / 70, 0, 1))
        const approach = 1.12 - 0.12 * Clamp(time / BITE, 0, 1)
        const shake =
          time >= BITE && time < JAW_FADE_START
            ? Math.sin(time * 0.3) *
              2.5 *
              (1 - (time - BITE) / (JAW_FADE_START - BITE))
            : 0
        const alpha =
          Clamp(time / 60, 0, 1) *
          (time < JAW_FADE_START
            ? 1
            : 0.55 *
              (1 - (time - JAW_FADE_START) / (JAW_FADE_END - JAW_FADE_START)))
        const scale = targetScale * approach
        upperJaw
          .setPosition(targetBody.x + shake, targetBody.y - (10 + open) * scale)
          .setScale(scale, scale)
          .setAlpha(alpha)
        lowerJaw
          .setPosition(
            targetBody.x + shake,
            targetBody.y + (10 + open * 0.8) * scale
          )
          .setScale(scale * 0.86, -scale * 0.8)
          .setAlpha(alpha)
      } else if (upperJaw.visible) {
        upperJaw.setVisible(false)
        lowerJaw.setVisible(false)
      }

      drawBiteFlash(
        front,
        targetBody.x,
        targetBody.y,
        (JAW_HALF_WIDTH - 7) * targetScale,
        time - BITE
      )

      for (const orb of orbs) {
        const progress = (time - DRAIN_START - orb.start) / ORB_TRAVEL
        if (progress <= 0 || progress >= 1) continue
        drawDrainOrb(front, orb.curve, progress, orb.sparkle, orb.motes)
      }

      if (hasHeal) {
        drawHealGlow(back, front, casterBody, casterScale, time - HEAL_START)
      }
    },
    onComplete: () => front.destroy()
  })

  front.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    back.destroy()
    upperJaw.destroy()
    lowerJaw.destroy()
  })
}
