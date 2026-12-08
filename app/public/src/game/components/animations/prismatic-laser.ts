import Phaser, { type GameObjects } from "phaser"
import { BOARD_HEIGHT, BOARD_WIDTH, CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Team } from "../../../../../types/enum/Game"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import { drawFourPointStar, getImpactCells, isBoardCell } from "./helpers"

const SWEEP = 220
const FADE_START = 480
const DURATION = 800
const ORB = 300
const ORB_LIFT = 30
const STRANDS_PER_COLUMN = 3
const FRONT_TRAIL = 44
const FRONT_FADE = 120
const STRAND_WIDTH = 0.58
const { Clamp, FloatBetween, Linear } = Phaser.Math

/** Visible-light spectrum, red (0) to violet (1), as a prism disperses white light. */
function spectrumColor(p: number) {
  return Phaser.Display.Color.HSVToRGB(Clamp(p, 0, 1) * 0.78, 0.85, 1)
    .color as number
}
const SPECTRUM = Array.from({ length: 7 }, (_, i) => spectrumColor(i / 6))

type Sparkle = {
  x: number
  y: number
  boardY: number
  drift: number
  size: number
  color: number
}

function lighten(color: number, amount: number) {
  const mix = (shift: number) => {
    const channel = (color >> shift) & 0xff
    return Math.round(channel + (255 - channel) * amount) << shift
  }
  return mix(16) | mix(8) | mix(0)
}

/**
 * Vertical beam whose alpha falls smoothly to zero at both sides and both ends,
 * using per-corner gradients so no stepped bands show at pixel-art scale.
 */
function drawSoftBeam(
  g: GameObjects.Graphics,
  canvas: boolean,
  centerX: number,
  top: number,
  bottom: number,
  halfWidth: number,
  color: number,
  alpha: number
) {
  const height = bottom - top
  if (height <= 0 || halfWidth <= 0 || alpha <= 0) return
  if (canvas) {
    g.fillStyle(color, alpha * 0.5)
    g.fillRect(centerX - halfWidth, top, halfWidth * 2, height)
    return
  }
  const feather = Math.min(28, height / 2)
  const left = centerX - halfWidth
  const c = color
  // Body: transparent at the edges, full alpha on the center line.
  g.fillGradientStyle(c, c, c, c, 0, alpha, 0, alpha)
  g.fillRect(left, top + feather, halfWidth, height - feather * 2)
  g.fillGradientStyle(c, c, c, c, alpha, 0, alpha, 0)
  g.fillRect(centerX, top + feather, halfWidth, height - feather * 2)
  // Caps: only the inner corner facing the body is opaque.
  g.fillGradientStyle(c, c, c, c, 0, 0, 0, alpha)
  g.fillRect(left, top, halfWidth, feather)
  g.fillGradientStyle(c, c, c, c, 0, 0, alpha, 0)
  g.fillRect(centerX, top, halfWidth, feather)
  g.fillGradientStyle(c, c, c, c, 0, alpha, 0, 0)
  g.fillRect(left, bottom - feather, halfWidth, feather)
  g.fillGradientStyle(c, c, c, c, alpha, 0, 0, 0)
  g.fillRect(centerX, bottom - feather, halfWidth, feather)
}

/**
 * Leading edge of the sweep: each strand's color brightens just behind the head,
 * capped by a white line that fades out toward the sides of the band.
 */
function drawSweepFront(
  g: GameObjects.Graphics,
  canvas: boolean,
  strands: { x: number; color: number }[],
  spacing: number,
  headY: number,
  trailSign: number,
  alpha: number
) {
  if (alpha <= 0 || strands.length === 0) return
  const left = Math.min(...strands.map((s) => s.x)) - spacing / 2
  const right = Math.max(...strands.map((s) => s.x)) + spacing / 2
  const mid = (left + right) / 2
  const half = (right - left) / 2
  const trailTop = trailSign < 0 ? headY - FRONT_TRAIL : headY
  // Trailing wash per strand: opaque at the head edge, clear at the trail end.
  const [a0, a1] = trailSign < 0 ? [0, alpha * 0.6] : [alpha * 0.6, 0]
  for (const strand of strands) {
    const c = lighten(strand.color, 0.3)
    if (canvas) g.fillStyle(c, alpha * 0.3)
    else g.fillGradientStyle(c, c, c, c, a0, a0, a1, a1)
    g.fillRect(strand.x - spacing / 2, trailTop, spacing, FRONT_TRAIL)
  }
  // Leading line with soft ends, and a faint halo just ahead of it.
  for (const [thickness, lineAlpha, offset] of [
    [7, 0.35, -trailSign * 3],
    [3, 1, 0]
  ] as const) {
    const y = headY + offset - thickness / 2
    const a = alpha * lineAlpha
    if (canvas) {
      g.fillStyle(0xffffff, a)
      g.fillRect(left, y, right - left, thickness)
      continue
    }
    const w = 0xffffff
    g.fillGradientStyle(w, w, w, w, 0, a, 0, a)
    g.fillRect(left - 8, y, half + 8, thickness)
    g.fillGradientStyle(w, w, w, w, a, 0, a, 0)
    g.fillRect(mid, y, half + 8, thickness)
  }
}

type OrbSpark = { angle: number; reach: number; color: number }

function createOrbSparks(): OrbSpark[] {
  return Array.from({ length: 10 }, (_, i) => ({
    angle: (i / 10) * Math.PI * 2 + FloatBetween(-0.2, 0.2),
    reach: FloatBetween(34, 56),
    color: spectrumColor(i / 9)
  }))
}

/** Iridescent orb with neon streaks and a closing star flash; p runs from 0 to 1. */
function drawPrismOrb(
  g: GameObjects.Graphics,
  x: number,
  y: number,
  p: number,
  t: number,
  sparks: OrbSpark[]
) {
  const orbAlpha = Math.min(1, p * 4) * (1 - Math.max(0, p - 0.75) * 4)
  const r = 6 + 6 * Math.min(1, p * 2)
  for (const [i, color] of SPECTRUM.entries()) {
    const a = (i / SPECTRUM.length) * Math.PI * 2 + t / 90
    g.fillStyle(color, 0.45 * orbAlpha)
    g.fillCircle(x + Math.cos(a) * 3, y + Math.sin(a) * 3, r + 3)
  }
  g.fillStyle(0xffffff, orbAlpha).fillCircle(x, y, r)
  const sp = Clamp((p - 0.1) / 0.8, 0, 1)
  if (sp > 0) {
    for (const spark of sparks) {
      const ax = Math.cos(spark.angle)
      const ay = Math.sin(spark.angle)
      const outer = spark.reach * sp
      const inner = Math.max(r, outer - 16)
      g.lineStyle(2, spark.color, 1 - sp * 0.7)
      g.lineBetween(
        x + ax * inner,
        y + ay * inner,
        x + ax * outer,
        y + ay * outer
      )
    }
  }
  if (p > 0.7) {
    const fp = (p - 0.7) / 0.3
    const flashAlpha = Math.sin(Math.PI * fp)
    drawFourPointStar(g, x, y, 18 + 16 * fp, 0xffffff, flashAlpha)
    drawFourPointStar(g, x, y, 8 + 6 * fp, 0xfff6c0, flashAlpha)
  }
}

/** Rainbow curtain covering the three-column band the server damages, swept from the caster's side. */
export const prismaticLaserAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  delay = 0,
  data
}) => {
  if (!isBoardCell(targetX, targetY)) return

  const caster = isBoardCell(positionX, positionY)
    ? pokemonsOnBoard.find(
        (pokemon) =>
          pokemon.active &&
          pokemon.positionX === positionX &&
          pokemon.positionY === positionY
      )
    : undefined
  const casterTeam =
    caster && "team" in caster.pokemon ? caster.pokemon.team : undefined
  // The server sweeps away from the caster's team side of the board.
  const direction =
    casterTeam !== undefined
      ? casterTeam === Team.RED_TEAM
        ? -1
        : 1
      : targetY >= positionY
        ? 1
        : -1
  const startBoardY = direction > 0 ? -0.5 : BOARD_HEIGHT - 0.5
  const endBoardY = direction > 0 ? BOARD_HEIGHT - 0.5 : -0.5
  const worldY = (boardY: number) =>
    transformEntityCoordinates(0, boardY, flip)[1]
  const startY = worldY(startBoardY)
  const endY = worldY(endBoardY)
  const top = Math.min(startY, endY) - 30
  const bottom = Math.max(startY, endY)

  const columns: number[] = []
  for (let dx = -1; dx <= 1; dx++) {
    const column = targetX + dx
    if (column >= 0 && column < BOARD_WIDTH) columns.push(column)
  }
  const strandSpacing = CELL_WIDTH / STRANDS_PER_COLUMN
  const strandXs = columns
    .flatMap((column) => {
      const [cellX] = transformEntityCoordinates(column, 0, flip)
      return Array.from(
        { length: STRANDS_PER_COLUMN },
        (_, i) => cellX + (i - (STRANDS_PER_COLUMN - 1) / 2) * strandSpacing
      )
    })
    .sort((a, b) => a - b)
  // Spread the spectrum across the band in screen order, red on the left to violet on the right.
  const strands = strandXs.map((x, index) => ({
    x,
    width: strandSpacing * STRAND_WIDTH,
    color: spectrumColor(index / Math.max(1, strandXs.length - 1)),
    phase: index * 1.7
  }))
  // Sparkles take the color of the strand of light they fall from.
  const strandColorAt = (x: number) =>
    strands.reduce((best, strand) =>
      Math.abs(strand.x - x) < Math.abs(best.x - x) ? strand : best
    ).color
  const canvas = scene.renderer.type === Phaser.CANVAS

  const cells = columns.flatMap((column) =>
    Array.from({ length: BOARD_HEIGHT }, (_, row) => {
      const [x, y] = transformEntityCoordinates(column, row, flip)
      return { x, y, boardY: row }
    })
  )
  const sparkles: Sparkle[] = cells.flatMap((cell) =>
    Array.from({ length: 2 }, () => {
      const x = cell.x + FloatBetween(-CELL_WIDTH / 2, CELL_WIDTH / 2)
      return {
        x,
        y: cell.y + FloatBetween(-50, 10),
        boardY: cell.boardY,
        drift: FloatBetween(-24, 24),
        size: FloatBetween(1.5, 3),
        color: strandColorAt(x)
      }
    })
  )

  // One contact orb per enemy the server hit, timed to when the sweep reaches its row.
  const hitCells = Array.isArray(data.targets)
    ? getImpactCells(data)
    : [{ x: targetX, y: targetY }]
  const impacts = hitCells.map(({ x, y }) => {
    const [worldX, cellY] = transformEntityCoordinates(x, y, flip)
    return {
      x: worldX,
      y: cellY - ORB_LIFT,
      start: (SWEEP * Math.abs(y - startBoardY)) / BOARD_HEIGHT,
      sparks: createOrbSparks()
    }
  })

  const effect = scene.add.container(0, 0).setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(effect)
  // Colors stay in normal blend so hues read as vivid; only thin cores and the front add light.
  const curtain = scene.add.graphics()
  const glow = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD)
  const details = scene.add.graphics()
  effect.add([curtain, glow, details])
  const trailSign = Math.sign(startY - endY)

  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!effect.active) return
      const t = counter.getValue() ?? 0
      curtain.clear()
      glow.clear()
      details.clear()

      const sweep = Clamp(t / SWEEP, 0, 1)
      const headBoardY = Linear(startBoardY, endBoardY, sweep)
      const headY = worldY(headBoardY)
      const fade = Clamp(1 - (t - FADE_START) / (DURATION - FADE_START), 0, 1)
      const reached = (boardY: number) =>
        (boardY - startBoardY) * direction <=
        (headBoardY - startBoardY) * direction
      const passedAt = (boardY: number) =>
        (SWEEP * Math.abs(boardY - startBoardY)) / BOARD_HEIGHT

      // Prismatic strands: each band keeps its own color, thinning as it fades.
      const frontOut = Clamp((t - SWEEP) / FRONT_FADE, 0, 1)
      const strandTop = Math.max(top, Math.min(startY, headY) - 30 * frontOut)
      const strandBottom = Math.min(bottom, Math.max(startY, headY))
      for (const strand of strands) {
        const shimmer = 1 + 0.14 * Math.sin(t / 55 + strand.phase)
        const width = strand.width * shimmer * (0.25 + 0.75 * fade)
        const alpha = fade * (0.85 + 0.15 * Math.sin(t / 80 + strand.phase))
        drawSoftBeam(
          curtain,
          canvas,
          strand.x,
          strandTop,
          strandBottom,
          width * 1.15,
          strand.color,
          alpha * 0.4
        )
        drawSoftBeam(
          curtain,
          canvas,
          strand.x,
          strandTop,
          strandBottom,
          width * 0.7,
          strand.color,
          alpha * 0.9
        )
        drawSoftBeam(
          glow,
          canvas,
          strand.x,
          strandTop,
          strandBottom,
          width * 0.2,
          lighten(strand.color, 0.5),
          alpha * 0.45
        )
        if (frontOut < 1) {
          glow.fillStyle(lighten(strand.color, 0.6), 0.8 * (1 - frontOut))
          glow.fillEllipse(strand.x, headY, width * 0.9, width * 0.5)
        }
      }
      drawSweepFront(
        glow,
        canvas,
        strands,
        strandSpacing,
        headY,
        trailSign,
        1 - frontOut
      )

      for (const sparkle of sparkles) {
        if (!reached(sparkle.boardY)) continue
        const age = t - passedAt(sparkle.boardY)
        const p = Clamp(age / (DURATION - passedAt(sparkle.boardY)), 0, 1)
        const twinkle = 0.6 + 0.4 * Math.sin(age / 40 + sparkle.drift)
        details.fillStyle(sparkle.color, (1 - p) * twinkle)
        details.fillRect(
          sparkle.x + sparkle.drift * p,
          sparkle.y + 18 * p,
          sparkle.size,
          sparkle.size
        )
      }

      // Contact orb on each enemy hit.
      for (const impact of impacts) {
        const age = t - impact.start
        if (age < 0 || age >= ORB) continue
        drawPrismOrb(details, impact.x, impact.y, age / ORB, t, impact.sparks)
      }
    },
    onComplete: () => effect.destroy()
  })
  effect.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}
