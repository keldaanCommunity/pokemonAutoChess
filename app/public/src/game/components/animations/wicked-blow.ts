import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawEllipseArc,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

const DURATION = 780
const CONTACT = 280

const CRIMSON = 0xd0103a
const DARK = 0x2a0610
const MAGENTA = 0xff3d9a
const ORANGE = 0xff9a1f
const CRIMSON_BRIGHT = 0xff2a4a
const VIOLET = 0x7a3cff
const WHITE = 0xffffff

// Caster aura: tinted copies behind the image, outer crimson rim first.
const RIM_DIRECTIONS = 8
const AURA_GROW = 80
const AURA_FADE: [number, number] = [220, 330]

// White wind ring swirling at the caster's feet.
const RING_END = 300
const RING_RADIUS: [number, number] = [32, 44]

// Dark flame wisps climbing the caster.
const WISP_COUNT = 7
const WISP_LIFE = 210

// Contact burst and shockwave arcs at the target.
const BURST_DURATION = 190
const ARC_STARTS = [0, 55, 110]
const ARC_LIFE = 360
const ARC_SPAN = 1.25
const ARC_SQUASH = 0.8
const SHARD_COUNT = 5
const SHARD_LIFE = 320

interface Wisp {
  start: number
  side: number
  offset: number
  height: number
  width: number
}

interface Shard {
  angle: number
  speed: number
  length: number
}

function drawWisp(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  alpha: number,
  lean: number
) {
  // A tapered tongue: dark body with a crimson edge, pointing up.
  graphics.fillStyle(CRIMSON_BRIGHT, alpha)
  graphics.fillTriangle(
    x - width,
    y,
    x + width,
    y,
    x + lean * 1.4,
    y - height * 1.15
  )
  graphics.fillStyle(DARK, alpha * 0.9)
  graphics.fillTriangle(
    x - width * 0.35,
    y,
    x + width * 0.35,
    y,
    x + lean,
    y - height * 0.7
  )
}

function drawBurst(
  graphics: GameObjects.Graphics,
  glow: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= BURST_DURATION) return
  const progress = elapsed / BURST_DURATION
  const alpha = clamp01(elapsed / 20) * (1 - progress) ** 1.3
  const expansion = progress * 12

  glow.fillStyle(MAGENTA, alpha * 0.32)
  glow.fillEllipse(x, y, 58 + expansion * 2, 42 + expansion * 1.4)
  graphics.fillStyle(ORANGE, alpha * 0.45)
  graphics.fillEllipse(x, y, 30 + expansion, 22 + expansion * 0.7)

  for (let ray = 0; ray < 12; ray++) {
    const rayAngle = angle + (ray * Math.PI * 2) / 12 + 0.12
    const dx = Math.cos(rayAngle)
    const dy = Math.sin(rayAngle)
    // Thrown forward: longer ahead of the punch, shorter behind it.
    const forward = 1 + 0.4 * Math.cos(rayAngle - angle)
    const long = ray % 2 === 0
    const inner = 4 + expansion * 0.3
    const outer = ((long ? 26 : 19) + expansion) * forward
    const width = long ? 4.5 : 3.5
    const color = ray % 4 === 1 ? VIOLET : long ? MAGENTA : ORANGE
    graphics.fillStyle(color, alpha * 0.95)
    graphics.fillTriangle(
      x + dx * inner - dy * width,
      y + dy * inner + dx * width,
      x + dx * outer,
      y + dy * outer,
      x + dx * inner + dy * width,
      y + dy * inner - dx * width
    )
  }

  const flash = clamp01((90 - elapsed) / 70)
  graphics.fillStyle(0xffd6ea, alpha)
  graphics.fillCircle(x, y, 8 + expansion * 0.3)
  graphics.fillStyle(WHITE, flash)
  graphics.fillCircle(x, y, 6 + expansion * 0.2)
}

function drawShockArc(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= ARC_LIFE) return
  const progress = elapsed / ARC_LIFE
  const eased = Phaser.Math.Easing.Cubic.Out(progress)
  const alpha = clamp01(elapsed / 30) * (1 - progress) ** 1.2
  const radius = 14 + eased * 44
  const start = angle - ARC_SPAN / 2
  const end = angle + ARC_SPAN / 2

  drawEllipseArc(
    graphics,
    x,
    y,
    radius + 6,
    (radius + 6) * ARC_SQUASH,
    start + 0.12,
    end - 0.12,
    WHITE,
    alpha * 0.8,
    2
  )
  drawEllipseArc(
    graphics,
    x,
    y,
    radius,
    radius * ARC_SQUASH,
    start,
    end,
    CRIMSON,
    alpha,
    6 * (1 - progress * 0.5)
  )
  drawEllipseArc(
    graphics,
    x,
    y,
    radius - 3.5,
    (radius - 3.5) * ARC_SQUASH,
    start + 0.08,
    end - 0.08,
    DARK,
    alpha,
    3 * (1 - progress * 0.5)
  )
}

export const wickedBlowAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  pokemonsOnBoard,
  targetX,
  targetY,
  flip,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return
  const hasTarget =
    isBoardCell(targetX, targetY) &&
    !(positionX === targetX && positionY === targetY)

  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetCellX, targetCellY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [casterCellX, casterCellY]
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const target = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const casterFallback = { x: casterCellX, y: casterCellY }
  const targetFallback = { x: targetCellX, y: targetCellY }

  const rims = [
    { tint: CRIMSON, radius: 4, alpha: 0.7, offset: 0 },
    { tint: DARK, radius: 2, alpha: 0.85, offset: Math.PI / RIM_DIRECTIONS }
  ].flatMap(({ tint, radius, alpha, offset }) =>
    Array.from({ length: RIM_DIRECTIONS }, (_, index) => ({
      overlay: addPokemonTintOverlay(scene, caster, tint, true),
      angle: offset + (index * Math.PI * 2) / RIM_DIRECTIONS,
      radius,
      alpha
    }))
  )

  const wisps: Wisp[] = Array.from({ length: WISP_COUNT }, (_, index) => ({
    start: 20 + index * 28 + Phaser.Math.FloatBetween(0, 14),
    side: index % 2 === 0 ? -1 : 1,
    offset: Phaser.Math.FloatBetween(0.75, 1.2),
    height: Phaser.Math.FloatBetween(16, 24),
    width: Phaser.Math.FloatBetween(3.5, 5)
  }))

  const casterAnchors = getPokemonAnchors(caster, casterFallback)
  const targetAnchors = getPokemonAnchors(target, targetFallback)
  const punchAngle = Math.atan2(
    targetAnchors.y - casterAnchors.y,
    targetAnchors.x - casterAnchors.x
  )
  const shards: Shard[] = Array.from({ length: SHARD_COUNT }, (_, index) => ({
    angle:
      punchAngle +
      ((index / (SHARD_COUNT - 1)) * 2 - 1) * 0.9 +
      Phaser.Math.FloatBetween(-0.12, 0.12),
    speed: Phaser.Math.FloatBetween(0.11, 0.16),
    length: Phaser.Math.FloatBetween(6, 10)
  }))

  const [behind, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON] as const,
    duration: DURATION,
    delay,
    companions: rims.map(({ overlay }) => overlay),
    onUpdate: (elapsed) => {
      const anchors = getPokemonAnchors(caster, casterFallback)
      const bodyHeight = Math.max(24, anchors.y - anchors.top)
      const halfWidth = Phaser.Math.Clamp(bodyHeight * 0.35, 10, 24)

      // Caster aura.
      const aura =
        clamp01(elapsed / AURA_GROW) *
        (1 - clamp01((elapsed - AURA_FADE[0]) / (AURA_FADE[1] - AURA_FADE[0])))
      if (caster) {
        const source = caster.sprite
        for (const rim of rims) {
          if (!rim.overlay) continue
          syncPokemonTintOverlay(rim.overlay, source, rim.alpha * aura)
          const wave = 1 + 0.3 * Math.sin(elapsed / 45 + rim.angle * 3)
          rim.overlay.setPosition(
            source.x + Math.cos(rim.angle) * rim.radius * wave,
            source.y + Math.sin(rim.angle) * rim.radius * wave
          )
        }
      }

      // Dark flame wisps climbing the body.
      for (const wisp of wisps) {
        const local = elapsed - wisp.start
        if (local < 0 || local >= WISP_LIFE) continue
        const life = local / WISP_LIFE
        const alpha = clamp01(local / 40) * (1 - life) ** 1.2
        const x = anchors.x + wisp.side * wisp.offset * halfWidth
        const y = anchors.y - 4 - life * bodyHeight * 0.75
        drawWisp(
          front,
          x,
          y,
          wisp.width * (1 - life * 0.4),
          wisp.height * (1 - life * 0.3),
          alpha,
          wisp.side * 2
        )
      }

      // Swirling wind ring at the feet: back half behind, front half in front.
      if (elapsed < RING_END) {
        const progress = elapsed / RING_END
        const alpha = clamp01(elapsed / 50) * (1 - progress) ** 0.8
        const radiusX = Phaser.Math.Linear(
          RING_RADIUS[0],
          RING_RADIUS[1],
          Phaser.Math.Easing.Quadratic.Out(progress)
        )
        const radiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO
        const spin = elapsed * 0.022
        for (let streak = 0; streak < 2; streak++) {
          const head = spin + streak * Math.PI
          for (let segment = 0; segment < 4; segment++) {
            const from = head - (segment + 1) * 0.35
            const to = head - segment * 0.35
            const fade = alpha * (1 - segment / 4)
            const inFront = Math.sin((from + to) / 2) > 0
            const layer = inFront ? front : behind
            const width = 3.5 - segment * 0.6
            // A crimson rim keeps the white streak readable on pale ground.
            drawEllipseArc(
              layer,
              anchors.x,
              anchors.y - 2,
              radiusX,
              radiusY,
              from,
              to,
              CRIMSON,
              fade * (inFront ? 0.55 : 0.8),
              width + 2.5,
              6
            )
            drawEllipseArc(
              layer,
              anchors.x,
              anchors.y - 2,
              radiusX,
              radiusY,
              from,
              to,
              WHITE,
              fade * (inFront ? 0.75 : 1),
              width,
              6
            )
          }
        }
      }

      if (!hasTarget) return

      // Contact on the target's shadow center.
      const hit = getPokemonAnchors(target, targetFallback)
      const hitX = hit.x
      const hitY = hit.y - 10
      const sinceContact = elapsed - CONTACT
      if (sinceContact < 0) return

      drawBurst(front, behind, hitX, hitY, punchAngle, sinceContact)
      for (const start of ARC_STARTS) {
        drawShockArc(front, hitX, hitY, punchAngle, sinceContact - start)
      }

      if (sinceContact < SHARD_LIFE) {
        const life = sinceContact / SHARD_LIFE
        const alpha = (1 - life) ** 1.1
        for (const shard of shards) {
          const distance = 10 + sinceContact * shard.speed
          const dx = Math.cos(shard.angle)
          const dy = Math.sin(shard.angle)
          const x = hitX + dx * distance
          const y = hitY + dy * distance
          front.lineStyle(2.5, CRIMSON, alpha)
          front.lineBetween(x, y, x - dx * shard.length, y - dy * shard.length)
        }
      }
    }
  })
}
