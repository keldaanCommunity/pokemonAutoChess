import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage is applied at the cast.
const DURATION = 1100
const CASTER_MIST_END = 700
const SPIRAL_DRAW = 200
const SPIRAL_END = 420
const WISP_START = 300
const WISP_FADE = [850, 1100]
const SHADOW_START = 300
const SHADOW_STAGGER = 35
const SHADOW_LIFETIME = 450
const SHADOW_COUNT = 10
const TINT_RISE = [300, 550]
const TINT_FADE = [850, 1100]
// Empowered cast (target had a status, double damage).
const EMPOWERED_WISP_GROW = 70
const DART = [370, 450]
const BURST = 450
const FLASH_LIFETIME = 100
const BURST_LIFETIME = 300
const GHOST_LIFETIME = 350
const GHOST_SPLIT = 16
const GHOST_ALPHA = 1
// The target's own flare stays darker than the ghosts so they read apart.
const FLARE_MIX = 0.55
const TONGUE_COUNT = 8
const TONGUE_REACH = 40

const MIST = 0x2a1038
const MIST_LIGHT = 0x5b286d
const MAGENTA = 0xff4fd8
const VIOLET = 0x8a2be2
const WISP_CORE = 0xffc4f4
const SHADOW = 0x24102f
const HEX_TINT = 0x2a1038

const random = Phaser.Math.FloatBetween

const WISP_SIDE = 22
const WISP_WIDTH = 7.5
const WISP_HEIGHT = 25
const SHADOW_REACH = 0.66
const TINT_ALPHA = 0.55

/** Inward-curling spiral, drawn up to `sweep` of its full length. */
function drawSpiral(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  rotation: number,
  sweep: number,
  alpha: number
) {
  const turns = Math.PI * 2.6
  const points: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= 28 * sweep; i++) {
    const t = i / 28
    const r = radius * (1 - t * 0.75)
    const angle = rotation + t * turns
    points.push(
      new Phaser.Math.Vector2(
        x + Math.cos(angle) * r,
        y + Math.sin(angle) * r * 0.85
      )
    )
  }
  if (points.length < 2) return
  graphics.lineStyle(5, VIOLET, 0.45 * alpha)
  graphics.strokePoints(points)
  graphics.lineStyle(2.5, MAGENTA, alpha)
  graphics.strokePoints(points)
}

/** Flame tongue from a base near (x, y) to a tip `length` away along `angle`. */
function drawTongue(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  start: number,
  length: number,
  width: number,
  color: number,
  alpha: number
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle) * 0.85
  const bx = x + cos * start
  const by = y + sin * start
  const tx = x + cos * (start + length)
  const ty = y + sin * (start + length)
  const nx = -Math.sin(angle) * width
  const ny = Math.cos(angle) * width
  const mx = x + cos * (start + length * 0.35)
  const my = y + sin * (start + length * 0.35)
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(
    [
      new Phaser.Math.Vector2(bx, by),
      new Phaser.Math.Vector2(mx + nx, my + ny),
      new Phaser.Math.Vector2(tx, ty),
      new Phaser.Math.Vector2(mx - nx, my - ny)
    ],
    true
  )
}

/** Teardrop flame with its round base at (x, y) and a swaying tip above. */
function drawFlame(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  sway: number,
  color: number,
  alpha: number
) {
  if (width <= 0 || height <= 0) return
  const curve = new Phaser.Curves.Path(x - width, y)
  curve.quadraticBezierTo(
    x + sway,
    y - height,
    x - width * 0.9 + sway * 0.3,
    y - height * 0.5
  )
  curve.quadraticBezierTo(
    x + width,
    y,
    x + width * 0.9 + sway * 0.6,
    y - height * 0.45
  )
  const points = curve.getPoints(10)
  // Round base, from the right side under the flame back to the left.
  for (let i = 1; i < 8; i++) {
    const angle = (i / 8) * Math.PI
    points.push(
      new Phaser.Math.Vector2(
        x + Math.cos(angle) * width,
        y + Math.sin(angle) * width * 0.8
      )
    )
  }
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(points, true)
}

function drawWisp(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  sway: number,
  alpha: number
) {
  drawFlame(graphics, x, y, width, height, sway, VIOLET, 0.85 * alpha)
  drawFlame(
    graphics,
    x,
    y - 1,
    width * 0.65,
    height * 0.72,
    sway * 0.8,
    MAGENTA,
    alpha
  )
  graphics.fillStyle(WISP_CORE, alpha)
  graphics.fillCircle(x, y - 1, width * 0.32)
}

export const hexAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  data
}) => {
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const hasTarget = isBoardCell(targetX, targetY)
  const targetCell = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const targetSprite = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const overlay = hasTarget
    ? addPokemonTintOverlay(scene, targetSprite, HEX_TINT)
    : undefined
  const empowered = hasTarget && data?.empowered === true
  const ghosts = empowered
    ? [-1, 1].map((side) => ({
        side,
        sprite: addPokemonTintOverlay(scene, targetSprite, MAGENTA, true)
      }))
    : []

  const mist = Array.from({ length: 6 }, (_, index) => ({
    angle: (index / 6) * Math.PI * 2 + random(-0.3, 0.3),
    size: random(14, 18),
    phase: random(0, Math.PI * 2),
    front: index % 3 === 1
  }))
  const spiralRotations = [random(0, Math.PI * 2), random(0, Math.PI * 2)]
  const wispPhases = [random(0, Math.PI * 2), random(0, Math.PI * 2)]
  const shadows = Array.from({ length: SHADOW_COUNT }, (_, index) => ({
    start: SHADOW_START + index * SHADOW_STAGGER + random(0, 30),
    offsetX: ((index % 5) - 2) * 10 + random(-4, 4),
    size: random(9, 13),
    reach: random(0.75, 1),
    phase: random(0, Math.PI * 2),
    front: index % 2 === 0
  }))
  const tongues = Array.from({ length: TONGUE_COUNT }, (_, index) => ({
    angle: (index / TONGUE_COUNT) * Math.PI * 2 + random(-0.25, 0.25),
    reach: random(0.8, 1.15),
    width: random(4, 5.5)
  }))

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: DURATION,
    delay,
    companions: [overlay, ...ghosts.map((ghost) => ghost.sprite)],
    onUpdate: (elapsed) => {
      drawCaster(elapsed)
      if (hasTarget) drawTarget(elapsed)
    }
  })

  const drawCaster = (elapsed: number) => {
    const strength =
      clamp01(elapsed / 100) * clamp01((CASTER_MIST_END - elapsed) / 200)
    if (strength <= 0) return
    const { x, center } = getPokemonAnchors(casterSprite, {
      x: casterCell[0],
      y: casterCell[1]
    })
    const swell = 0.85 + 0.25 * clamp01(elapsed / 400)
    for (const puff of mist) {
      const angle = puff.angle + elapsed * 0.0015
      const tremble = Math.sin(elapsed * 0.05 + puff.phase) * 1.5
      const px = x + Math.cos(angle) * 16 * swell + tremble
      const py = center + Math.sin(angle) * 13 * swell
      const shape = puff.phase + elapsed * 0.01
      if (puff.front) {
        drawSmokeCloud(
          front,
          px,
          py,
          puff.size * 0.8 * swell,
          puff.size * 0.65 * swell,
          MIST_LIGHT,
          0.45 * strength,
          shape
        )
        continue
      }
      // Violet glow around a dark core, behind the caster.
      drawSmokeCloud(
        back,
        px,
        py,
        puff.size * 1.35 * swell,
        puff.size * 1.1 * swell,
        VIOLET,
        0.4 * strength,
        shape
      )
      drawSmokeCloud(
        back,
        px,
        py,
        puff.size * swell,
        puff.size * 0.8 * swell,
        MIST,
        0.8 * strength,
        shape + 1
      )
    }
  }

  const drawTarget = (elapsed: number) => {
    const { x, y, top, center } = getPokemonAnchors(targetSprite, {
      x: targetCell[0],
      y: targetCell[1]
    })
    const height = Math.max(20, y - top)

    // Spirals curl in on both sides, then collapse into the wisps.
    for (const [index, sideSign] of [-1, 1].entries()) {
      const sx = x + sideSign * WISP_SIDE
      if (elapsed < SPIRAL_END) {
        const collapse = clamp01(
          (elapsed - WISP_START) / (SPIRAL_END - WISP_START)
        )
        drawSpiral(
          front,
          sx,
          center,
          14 * (1 - collapse * 0.8),
          spiralRotations[index] + elapsed * 0.012 * sideSign,
          clamp01(elapsed / SPIRAL_DRAW),
          1 - collapse
        )
      }

      const grow = clamp01(
        (elapsed - WISP_START) / (empowered ? EMPOWERED_WISP_GROW : 140)
      )
      if (grow <= 0) continue
      if (empowered) {
        if (elapsed >= DART[1]) continue
        // The wisps dart into the target's body.
        const dart = Phaser.Math.Easing.Sine.InOut(
          clamp01((elapsed - DART[0]) / (DART[1] - DART[0]))
        )
        drawWisp(
          front,
          Phaser.Math.Linear(sx, x, dart),
          Phaser.Math.Linear(center + 6, center + 4, dart),
          WISP_WIDTH * grow * (1 - dart * 0.35),
          WISP_HEIGHT * grow * (1 - dart * 0.45),
          -sideSign * dart * 8,
          1
        )
        continue
      }
      const fade = clamp01(
        (elapsed - WISP_FADE[0]) / (WISP_FADE[1] - WISP_FADE[0])
      )
      const flicker = 1 + Math.sin(elapsed * 0.03 + wispPhases[index]) * 0.12
      const rise = 8 * clamp01((elapsed - WISP_START) / 550) + fade * 10
      drawWisp(
        front,
        sx,
        center + 6 - rise,
        WISP_WIDTH * grow * (1 - fade * 0.7),
        WISP_HEIGHT * grow * flicker * (1 - fade * 0.6),
        Math.sin(elapsed * 0.018 + wispPhases[index]) * 3,
        1 - fade
      )
    }

    // Darkness climbing from the target's feet.
    for (const puff of shadows) {
      const p = (elapsed - puff.start) / SHADOW_LIFETIME
      if (p < 0 || p >= 1) continue
      const climb = Phaser.Math.Easing.Quadratic.Out(p)
      const alpha = clamp01(p * 5) * (1 - p) ** 1.2
      const layer = puff.front ? front : back
      const px = x + puff.offsetX + Math.sin(p * 6 + puff.phase) * 3
      const py = y - height * SHADOW_REACH * puff.reach * climb
      const radius = puff.size * (1 - p * 0.3)
      layer.lineStyle(2, SHADOW, 0.55 * alpha)
      layer.lineBetween(px, y, px + Math.sin(puff.phase) * 2, py)
      // Violet rim so the dark smoke still reads on dark ground.
      drawSmokeCloud(
        layer,
        px,
        py,
        radius * 1.3,
        puff.size * 1.15,
        MIST_LIGHT,
        0.65 * alpha,
        puff.phase + p * 3
      )
      drawSmokeCloud(
        layer,
        px,
        py,
        radius,
        puff.size * 0.9,
        SHADOW,
        (puff.front ? 0.6 : 0.8) * alpha,
        puff.phase + p * 3
      )
    }

    if (empowered) drawBurst(elapsed, x, center)

    const tint =
      TINT_ALPHA *
      clamp01((elapsed - TINT_RISE[0]) / (TINT_RISE[1] - TINT_RISE[0])) *
      (1 - clamp01((elapsed - TINT_FADE[0]) / (TINT_FADE[1] - TINT_FADE[0])))
    const sourceAlpha = targetSprite?.sprite.alpha ?? 1
    const flare = empowered
      ? 1 - clamp01((elapsed - BURST) / GHOST_LIFETIME)
      : 0
    const flaring = empowered && elapsed >= BURST && flare > 0
    overlay?.setTint(
      flaring
        ? interpolateColor(HEX_TINT, MAGENTA, flare * FLARE_MIX)
        : HEX_TINT
    )
    syncPokemonTintOverlay(
      overlay,
      targetSprite?.sprite,
      (flaring ? Math.max(tint, 0.6 * flare) : tint) * sourceAlpha
    )

    // Two magenta copies split apart behind the target: the damage doubles.
    for (const ghost of ghosts) {
      const p = (elapsed - BURST) / GHOST_LIFETIME
      const alpha = p >= 0 && p < 1 ? GHOST_ALPHA * (1 - p) * sourceAlpha : 0
      syncPokemonTintOverlay(ghost.sprite, targetSprite?.sprite, alpha)
      if (alpha > 0 && ghost.sprite) {
        ghost.sprite.x +=
          ghost.side * GHOST_SPLIT * Phaser.Math.Easing.Quartic.Out(p)
      }
    }
  }

  /** Flame tongues behind an afflicted target and a flash on its body. */
  const drawBurst = (elapsed: number, x: number, center: number) => {
    const p = (elapsed - BURST) / BURST_LIFETIME
    if (p < 0 || p >= 1) return
    const spread = Phaser.Math.Easing.Quadratic.Out(p)
    const alpha = (1 - p) ** 0.8
    for (const tongue of tongues) {
      const reach = TONGUE_REACH * tongue.reach
      const start = 6 + reach * 0.5 * spread
      const length = (reach * 0.5 + 6) * (0.5 + spread * 0.5) * (1 - p * 0.4)
      const width = tongue.width * (1 - p * 0.5)
      drawTongue(
        back,
        x,
        center,
        tongue.angle,
        start,
        length,
        width * 1.5,
        VIOLET,
        0.75 * alpha
      )
      drawTongue(
        back,
        x,
        center,
        tongue.angle,
        start + 1,
        length * 0.8,
        width,
        MAGENTA,
        alpha
      )
    }
    const flash = clamp01((elapsed - BURST) / FLASH_LIFETIME)
    if (flash < 1) {
      const radius = 9 * (1 - flash)
      front.fillStyle(MAGENTA, 0.5 * (1 - flash))
      front.fillCircle(x, center, radius + 3)
      front.fillStyle(WISP_CORE, 0.85 * (1 - flash))
      front.fillCircle(x, center, radius)
    }
  }
}
