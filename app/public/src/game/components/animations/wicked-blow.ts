import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  drawEllipseArc,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Urshifu Single's Attack sprite at natural speed (1/36 s frame units): it
// leaps on frames 1-3 and lands its punch, with its own crimson swipe, on
// frame 4. The caster timings below are written for the punch at CONTACT and
// follow it when the sprite is compressed to fit a fast attack slot.
const SPRITE_DURATION = 28 * DURATION_UNIT_MS
const SPRITE_PUNCH = 12 * DURATION_UNIT_MS
const CONTACT = 280
const IMPACT_SPAN = 500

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

// Contact burst, crush ring and shards, all centered on the target.
const BURST_DURATION = 260
const BURST_HOLD = 70
const RING_LIFE = 220
const RING_DELAY = 30
const RING_SPAN: [number, number] = [18, 36]
const RING_SQUASH = 0.8
const SHARD_COUNT = 5
const SHARD_LIFE = 320
const SHARD_REACH = 30

// Target hit flash: white, then crimson, over the sprite.
const FLASH_WHITE_END = 80
const FLASH_CRIMSON: [number, number, number] = [30, 70, 160]

interface Wisp {
  start: number
  side: number
  offset: number
  height: number
  width: number
}

interface Shard {
  angle: number
  reach: number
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
  // Hold at full strength briefly (hit-stop), then fade.
  const fade = clamp01((elapsed - BURST_HOLD) / (BURST_DURATION - BURST_HOLD))
  const alpha = clamp01(elapsed / 20) * (1 - fade) ** 1.3
  const expansion = progress * 14

  glow.fillStyle(MAGENTA, alpha * 0.34)
  glow.fillEllipse(x, y, 80 + expansion * 2, 58 + expansion * 1.4)
  glow.fillStyle(ORANGE, alpha * 0.45)
  glow.fillEllipse(x, y, 40 + expansion, 29 + expansion * 0.7)

  for (let ray = 0; ray < 12; ray++) {
    const rayAngle = angle + (ray * Math.PI * 2) / 12 + 0.12
    const dx = Math.cos(rayAngle)
    const dy = Math.sin(rayAngle)
    // Thrown forward: longer ahead of the punch, shorter behind it.
    const forward = 1 + 0.4 * Math.cos(rayAngle - angle)
    const long = ray % 2 === 0
    const inner = 5 + expansion * 0.3
    const outer = ((long ? 30 : 22) + expansion * 0.6) * forward
    const width = long ? 5.5 : 4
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

  const flash = clamp01((BURST_HOLD + 50 - elapsed) / 50)
  graphics.fillStyle(0xffd6ea, alpha)
  graphics.fillCircle(x, y, 11 + expansion * 0.3)
  graphics.fillStyle(WHITE, flash)
  graphics.fillCircle(x, y, 8 + expansion * 0.2)
}

function drawCrushRing(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= RING_LIFE) return
  const progress = elapsed / RING_LIFE
  const eased = Phaser.Math.Easing.Cubic.Out(progress)
  const alpha = clamp01(elapsed / 25) * (1 - progress) ** 1.2
  const radius = Phaser.Math.Linear(RING_SPAN[0], RING_SPAN[1], eased)
  const full = Math.PI * 2
  const thickness = 1 - progress * 0.5

  drawEllipseArc(
    graphics,
    x,
    y,
    radius + 4.5,
    (radius + 4.5) * RING_SQUASH,
    0,
    full,
    WHITE,
    alpha * 0.85,
    2,
    32
  )
  drawEllipseArc(
    graphics,
    x,
    y,
    radius,
    radius * RING_SQUASH,
    0,
    full,
    CRIMSON,
    alpha,
    6 * thickness,
    32
  )
  drawEllipseArc(
    graphics,
    x,
    y,
    radius - 3.5,
    (radius - 3.5) * RING_SQUASH,
    0,
    full,
    DARK,
    alpha,
    3 * thickness,
    32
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
  // Contact on the sprite's punch frame, sped up like the sprite.
  const [contact] = getSpriteFrameTimes(
    caster,
    Ability.WICKED_BLOW,
    SPRITE_DURATION,
    [SPRITE_PUNCH]
  )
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
  const shardOffset = Phaser.Math.FloatBetween(0, Math.PI * 2)
  const shards: Shard[] = Array.from({ length: SHARD_COUNT }, (_, index) => ({
    angle:
      shardOffset +
      (index * Math.PI * 2) / SHARD_COUNT +
      Phaser.Math.FloatBetween(-0.25, 0.25),
    reach: Phaser.Math.FloatBetween(0.8, 1) * SHARD_REACH,
    length: Phaser.Math.FloatBetween(6, 10)
  }))

  const flashes = hasTarget
    ? {
        white: addPokemonTintOverlay(scene, target, WHITE),
        crimson: addPokemonTintOverlay(scene, target, CRIMSON)
      }
    : undefined

  const [behind, front] = addProceduralEffect(scene, {
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON] as const,
    duration: contact + IMPACT_SPAN,
    delay,
    companions: [
      ...rims.map(({ overlay }) => overlay),
      flashes?.white,
      flashes?.crimson
    ],
    onUpdate: (elapsed) => {
      // Caster cues run on the punch's clock.
      const casterTime = (elapsed * CONTACT) / contact
      const anchors = getPokemonAnchors(caster, casterFallback)
      const bodyHeight = Math.max(24, anchors.y - anchors.top)
      const halfWidth = Phaser.Math.Clamp(bodyHeight * 0.35, 10, 24)

      // Caster aura.
      const aura =
        clamp01(casterTime / AURA_GROW) *
        (1 -
          clamp01((casterTime - AURA_FADE[0]) / (AURA_FADE[1] - AURA_FADE[0])))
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
        const local = casterTime - wisp.start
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
      if (casterTime < RING_END) {
        const progress = casterTime / RING_END
        const alpha = clamp01(casterTime / 50) * (1 - progress) ** 0.8
        const radiusX = Phaser.Math.Linear(
          RING_RADIUS[0],
          RING_RADIUS[1],
          Phaser.Math.Easing.Quadratic.Out(progress)
        )
        const radiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO
        const spin = casterTime * 0.022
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
      const sinceContact = elapsed - contact
      if (sinceContact < 0) return

      if (flashes && target) {
        const white = clamp01(1 - sinceContact / FLASH_WHITE_END)
        const [rise, peak, end] = FLASH_CRIMSON
        const crimson =
          clamp01((sinceContact - rise) / (peak - rise)) *
          clamp01((end - sinceContact) / (end - peak))
        syncPokemonTintOverlay(flashes.white, target.sprite, white * 0.85)
        syncPokemonTintOverlay(flashes.crimson, target.sprite, crimson * 0.55)
      }

      drawBurst(front, behind, hitX, hitY, punchAngle, sinceContact)
      drawCrushRing(front, hitX, hitY, sinceContact - RING_DELAY)

      if (sinceContact < SHARD_LIFE) {
        const life = sinceContact / SHARD_LIFE
        const alpha = (1 - life) ** 1.1
        const travel = Phaser.Math.Easing.Cubic.Out(life)
        for (const shard of shards) {
          const distance = 10 + travel * shard.reach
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
