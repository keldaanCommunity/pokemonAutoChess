import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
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
const TENDRIL_SEGMENTS = 7
const DRIP_COUNT = 4
const DRIP_SLIDE = 300
const SPLAT_LIFETIME = 160

const ACID_DARK = 0x4a1580
const ACID = 0x9b3cf0
const ACID_LIGHT = 0xd88cff
const ACID_CORE = 0xf0d0ff
const ACID_FRONT = 0xb24dff

const random = Phaser.Math.FloatBetween

type RimCopy = {
  overlay: GameObjects.Sprite | undefined
  angle: number
  radius: number
  alpha: number
}

export const acidArmorAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  pokemonsOnBoard,
  flip,
  delay = 0
}) => {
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

  const tendrils = Array.from({ length: TENDRIL_COUNT }, (_, index) => {
    const side = index % 2 === 0 ? -1 : 1
    return {
      start: 60 + index * 55 + random(0, 30),
      side,
      spread: random(0.55, 1.05),
      height: random(0.05, 0.6),
      rise: random(26, 40),
      length: random(22, 32),
      sway: random(3, 6),
      phase: random(0, Math.PI * 2)
    }
  })
  const drips = Array.from({ length: DRIP_COUNT }, (_, index) => ({
    start: 220 + index * 90 + random(0, 30),
    offset: (index % 2 === 0 ? -1 : 1) * random(0.3, 0.75),
    height: random(0.35, 0.6),
    radius: random(3.5, 4.2)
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
      const anchors = getPokemonAnchors(caster, fallback)
      const bodyHeight = Math.max(24, anchors.y - anchors.top)
      const halfWidth = Phaser.Math.Clamp(bodyHeight * 0.5, 14, 32)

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
        const progress = clamp01((elapsed - tendril.start) / TENDRIL_LIFETIME)
        if (progress <= 0 || progress >= 1) continue
        const alpha = Math.min(1, progress * 4) * (1 - progress) ** 1.5 * fade
        const baseX = anchors.x + tendril.side * tendril.spread * halfWidth
        const baseY =
          anchors.top +
          tendril.height * bodyHeight -
          tendril.rise * Phaser.Math.Easing.Quadratic.Out(progress)
        const points = Array.from({ length: TENDRIL_SEGMENTS + 1 }, (_, j) => {
          const u = j / TENDRIL_SEGMENTS
          return {
            u,
            x:
              baseX +
              Math.sin(tendril.phase + u * 3 + elapsed / 110) *
                tendril.sway *
                u +
              tendril.side * u * 4,
            y: baseY - u * tendril.length
          }
        })
        for (let j = 0; j < TENDRIL_SEGMENTS; j++) {
          const a = points[j]
          const b = points[j + 1]
          const width = 6.5 * (1 - a.u) + 1.5
          back.lineStyle(width, ACID, 0.9 * alpha)
          back.lineBetween(a.x, a.y, b.x, b.y)
          back.lineStyle(Math.max(1, width * 0.4), ACID_LIGHT, 0.9 * alpha)
          back.lineBetween(a.x, a.y, b.x, b.y)
        }
      }

      for (const drip of drips) {
        const local = elapsed - drip.start
        if (local <= 0) continue
        const x = anchors.x + drip.offset * halfWidth
        const groundY = anchors.y - 2
        const r = drip.radius
        if (local < DRIP_SLIDE) {
          const startY = anchors.top + drip.height * bodyHeight
          const y = Phaser.Math.Linear(
            startY,
            groundY,
            Phaser.Math.Easing.Quadratic.In(local / DRIP_SLIDE)
          )
          fore.fillStyle(ACID, 0.95)
          fore.fillTriangle(x, y - r * 3.2, x - r, y, x + r, y)
          fore.fillCircle(x, y, r)
          fore.lineStyle(1, ACID_DARK, 0.9)
          fore.strokeCircle(x, y, r)
          fore.fillStyle(ACID_CORE, 0.95)
          fore.fillRect(x - r * 0.5, y - r * 0.6, 1.5, 1.5)
          continue
        }
        const splat = clamp01((local - DRIP_SLIDE) / SPLAT_LIFETIME)
        if (splat >= 1) continue
        const width = 8 + 10 * splat
        const height = width * GROUND_EFFECT_HEIGHT_RATIO
        fore.fillStyle(ACID, 0.8 * (1 - splat))
        fore.fillEllipse(x, groundY, width, height)
        fore.lineStyle(1, ACID_DARK, 0.8 * (1 - splat))
        fore.strokeEllipse(x, groundY, width, height)
      }
    }
  })
}
