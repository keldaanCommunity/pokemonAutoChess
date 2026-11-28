import type Phaser from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { distanceE } from "../../../../../utils/distance"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"

type Layer = Phaser.GameObjects.Graphics

const CASTER_TOTAL = 1500
const DIVE_DURATION = 380
const SUBMERGE_DURATION = 640
const EMERGE_START = 300
const EMERGE_DURATION = 420
const DOME_START = 520
const DOME_DURATION = 520
const RING_START = 560
const RING_DURATION = 560
const VEIL_START = 1100
const ALLY_START = 700
const ALLY_DURATION = 900
const ALLY_MAX_STAGGER = 240
const GROUND_Y = 8
const SUBMERGE_MIN_ALPHA = 0.15
const RING_RADIUS = 120
const RING_SQUASH = 0.36

const WATER = 0x4fd8ff
const WATER_BRIGHT = 0x59e6ff
const WATER_PALE = 0xbff6ff
const DOME_TINT = 0x86b6ff
const HEAL_GREEN = 0x7dffb0

const clamp = (value: number) => Math.max(0, Math.min(1, value))

function drawDroplet(g: Layer, x: number, y: number, r: number, a: number) {
  g.fillStyle(WATER_PALE, a)
  g.fillCircle(x, y, r)
  g.fillStyle(0xffffff, a * 0.7)
  g.fillCircle(x - r * 0.3, y - r * 0.3, r * 0.45)
}

function drawBubble(g: Layer, x: number, y: number, r: number, a: number) {
  g.lineStyle(1.5, WATER_PALE, a)
  g.strokeCircle(x, y, r)
  g.fillStyle(WATER_PALE, a * 0.18)
  g.fillCircle(x, y, r)
  g.fillStyle(0xffffff, a * 0.8)
  g.fillCircle(x - r * 0.35, y - r * 0.35, r * 0.25)
}

function drawGroundRipple(
  g: Layer,
  progress: number,
  alpha: number,
  maxRadius: number,
  squash: number
) {
  const rx = 12 + progress * maxRadius
  const ry = rx * squash
  g.lineStyle(4, WATER_BRIGHT, alpha * 0.55)
  g.strokeEllipse(0, GROUND_Y, rx * 2, ry * 2)
  g.lineStyle(1.5, 0xffffff, alpha * 0.9)
  g.strokeEllipse(0, GROUND_Y, rx * 2 - 4, ry * 2 - 1.5)
}

export const aquaRingAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  flip,
  delay,
  data,
  pokemonsOnBoard
}) => {
  const baseDelay = Math.max(0, delay ?? 0)
  const [x, y] = transformEntityCoordinates(positionX, positionY, flip)

  const origin = data?.origin
  const moved =
    origin &&
    Number.isInteger(origin?.x) &&
    Number.isInteger(origin?.y) &&
    origin.x >= 0 &&
    origin.y >= 0 &&
    (origin.x !== positionX || origin.y !== positionY)

  if (moved) {
    const [ox, oy] = transformEntityCoordinates(origin.x, origin.y, flip)
    const diveBack = scene.add
      .graphics({ x: ox, y: oy })
      .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
    const diveFront = scene.add
      .graphics({ x: ox, y: oy })
      .setDepth(DEPTH.PROJECTILE)
    scene.abilitiesVfxGroup?.add(diveBack)
    scene.abilitiesVfxGroup?.add(diveFront)

    const droplets = Array.from({ length: 10 }, (_, i) => ({
      angle: -Math.PI / 2 + (i - 4.5) * 0.24,
      speed: 60 + ((i * 37) % 45),
      size: 1.6 + ((i * 13) % 3)
    }))

    scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: DIVE_DURATION,
      delay: baseDelay,
      onUpdate: (tween) => {
        if (!diveBack.active || !diveFront.active) return
        const t = tween.progress * DIVE_DURATION
        diveBack.clear()
        diveFront.clear()

        const alpha = clamp(t / 90) * clamp((DIVE_DURATION - t) / 160)
        drawGroundRipple(diveBack, clamp(t / DIVE_DURATION), alpha, 46, 0.38)
        if (t > 60) {
          drawGroundRipple(
            diveBack,
            clamp((t - 60) / (DIVE_DURATION - 60)),
            alpha * 0.7,
            34,
            0.38
          )
        }

        const spray = clamp((t - 40) / 120) * clamp((DIVE_DURATION - t) / 180)
        if (spray > 0) {
          diveBack.fillStyle(WATER_BRIGHT, spray * 0.3)
          diveBack.fillEllipse(0, GROUND_Y - 4, 52, 18)
          for (const d of droplets) {
            const ft = clamp(t / DIVE_DURATION)
            const px = Math.cos(d.angle) * d.speed * ft * 1.4
            const py =
              GROUND_Y - 6 + Math.sin(d.angle) * d.speed * ft - 40 * ft * ft
            drawDroplet(diveFront, px, py, d.size, spray * 0.9)
          }
        }
      },
      onComplete: () => {
        if (diveBack.active) diveBack.destroy()
        if (diveFront.active) diveFront.destroy()
      }
    })

    const casterSprite = Array.isArray(pokemonsOnBoard)
      ? pokemonsOnBoard.find(
          (p) =>
            p.positionX === positionX && p.positionY === positionY && p.active
        )
      : undefined
    if (casterSprite) {
      scene.tweens.addCounter({
        from: 0,
        to: 1,
        duration: SUBMERGE_DURATION,
        delay: baseDelay,
        onUpdate: (tween) => {
          if (!casterSprite.active) return
          const p = tween.progress
          const fade = p < 0.5 ? 1 - p * 2 : (p - 0.5) * 2
          casterSprite.alpha =
            SUBMERGE_MIN_ALPHA + fade * (1 - SUBMERGE_MIN_ALPHA)
        },
        onComplete: () => {
          if (casterSprite.active) casterSprite.alpha = 1
        }
      })
    }
  }

  const back = scene.add
    .graphics({ x, y })
    .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const front = scene.add.graphics({ x, y }).setDepth(DEPTH.PROJECTILE)
  scene.abilitiesVfxGroup?.add(back)
  scene.abilitiesVfxGroup?.add(front)

  const bubbles = Array.from({ length: 7 }, (_, i) => ({
    x: (i - 3) * 9 + ((i * 17) % 7) - 3,
    size: 2 + ((i * 7) % 3),
    delay: i * 70,
    wobble: 0.004 + (i % 3) * 0.001
  }))

  scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: CASTER_TOTAL,
    delay: baseDelay,
    onUpdate: (tween) => {
      if (!back.active || !front.active) return
      const t = tween.progress * CASTER_TOTAL
      back.clear()
      front.clear()

      const emerge =
        clamp((t - EMERGE_START) / 120) *
        clamp((EMERGE_START + EMERGE_DURATION - t) / 200)
      if (emerge > 0) {
        const rise = clamp((t - EMERGE_START) / EMERGE_DURATION)
        const height = 30 + rise * 46
        back.fillStyle(WATER_BRIGHT, emerge * 0.4)
        back.fillEllipse(0, GROUND_Y - height * 0.45, 30, height)
        back.fillStyle(WATER_PALE, emerge * 0.35)
        back.fillEllipse(0, GROUND_Y - height * 0.45, 14, height * 0.9)
        front.fillStyle(0xffffff, emerge * 0.3)
        front.fillEllipse(0, GROUND_Y - height - 4, 26, 12)
        for (let i = 0; i < 8; i++) {
          const ft = rise * 1.1
          const side = i % 2 ? 1 : -1
          const px = side * (10 + (i >> 1) * 7) * ft
          const py = GROUND_Y - height * 0.7 - ft * 26 + 30 * ft * ft
          drawDroplet(front, px, py, 1.6 + (i % 3) * 0.5, emerge * 0.85)
        }
        drawGroundRipple(back, clamp(t / 420) * 0.6, emerge, 40, 0.38)
      }

      const dome =
        clamp((t - DOME_START) / 200) *
        clamp((DOME_START + DOME_DURATION - t) / 240)
      if (dome > 0) {
        const swell = 0.82 + dome * 0.18
        back.fillStyle(DOME_TINT, dome * 0.22)
        back.fillEllipse(0, -18, 96 * swell, 84 * swell)
        back.fillStyle(WATER, dome * 0.14)
        back.fillEllipse(0, -10, 74 * swell, 56 * swell)
        back.lineStyle(3, WATER_PALE, dome * 0.75)
        back.strokeEllipse(0, -18, 92 * swell, 80 * swell)
        const segments = 20
        front.lineStyle(2.5, 0xffffff, dome * 0.85)
        front.beginPath()
        for (let i = 0; i <= segments; i++) {
          const a = (i / segments) * Math.PI
          const px = Math.cos(a) * 46 * swell
          const py = -18 + Math.sin(a) * 40 * swell
          if (i === 0) front.moveTo(px, py)
          else front.lineTo(px, py)
        }
        front.strokePath()
      }

      const rings = clamp((t - RING_START) / RING_DURATION)
      if (rings > 0 && rings < 1) {
        const fade = Math.sin(Math.PI * clamp(rings * 1.1))
        drawGroundRipple(back, rings, fade, RING_RADIUS, RING_SQUASH)
        const p2 = clamp(rings * 1.25 - 0.25)
        if (p2 > 0 && p2 < 1) {
          const fade2 = Math.sin(Math.PI * clamp(p2 * 1.15))
          drawGroundRipple(
            back,
            p2,
            fade2 * 0.85,
            RING_RADIUS * 0.82,
            RING_SQUASH
          )
        }
      }

      const ringBubbles =
        clamp((t - DOME_START) / 250) * clamp((1250 - t) / 300)
      if (ringBubbles > 0) {
        for (const b of bubbles) {
          const bt = clamp((t - DOME_START - b.delay) / 600)
          if (bt <= 0 || bt >= 1) continue
          const rise = Math.sin(Math.PI * bt)
          drawBubble(
            back,
            b.x + Math.sin(t * b.wobble + b.delay) * 4,
            GROUND_Y - 10 - bt * 44,
            b.size + rise * 1.5,
            ringBubbles * rise * 0.85
          )
        }
      }

      const veil =
        clamp((t - VEIL_START) / 150) * clamp((CASTER_TOTAL - t) / 250)
      if (veil > 0) {
        back.fillStyle(WATER, veil * 0.14)
        back.fillEllipse(0, GROUND_Y, 60, 20)
        back.fillStyle(WATER_PALE, veil * 0.2)
        back.fillEllipse(0, -14, 44, 48)
        drawBubble(back, -8, -30 - (((t - VEIL_START) * 0.03) % 20), 2, veil)
        drawBubble(back, 10, -22 - (((t - VEIL_START) * 0.025) % 16), 1.5, veil)
      }
    },
    onComplete: () => {
      if (back.active) back.destroy()
      if (front.active) front.destroy()
    }
  })

  const allies: unknown = data?.allies
  if (!Array.isArray(allies)) return
  for (const ally of allies.slice(0, 48)) {
    if (
      !Number.isInteger(ally?.x) ||
      !Number.isInteger(ally?.y) ||
      ally.x < 0 ||
      ally.y < 0
    ) {
      continue
    }
    const [ax, ay] = transformEntityCoordinates(ally.x, ally.y, flip)
    const allyBack = scene.add
      .graphics({ x: ax, y: ay })
      .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
    const allyFront = scene.add
      .graphics({ x: ax, y: ay })
      .setDepth(DEPTH.PROJECTILE)
    scene.abilitiesVfxGroup?.add(allyBack)
    scene.abilitiesVfxGroup?.add(allyFront)
    const stagger = Math.min(
      ALLY_MAX_STAGGER,
      distanceE(positionX, positionY, ally.x, ally.y) * 25
    )

    const drops = Array.from({ length: 6 }, (_, i) => ({
      x: (i - 2.5) * 7,
      delay: i * 60,
      size: 1.5 + ((i * 11) % 3)
    }))

    scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: ALLY_DURATION,
      delay: baseDelay + ALLY_START + stagger,
      onUpdate: (tween) => {
        if (!allyBack.active || !allyFront.active) return
        const t = tween.progress * ALLY_DURATION
        allyBack.clear()
        allyFront.clear()

        const ripple = clamp(t / 480)
        if (ripple > 0 && ripple < 1) {
          const fade = Math.sin(Math.PI * ripple)
          drawGroundRipple(allyBack, ripple, fade, 30, 0.38)
        }

        const glow = clamp((t - 100) / 250) * clamp((750 - t) / 350)
        if (glow > 0) {
          allyBack.fillStyle(HEAL_GREEN, glow * 0.16)
          allyBack.fillEllipse(0, GROUND_Y, 44, 15)
          allyFront.fillStyle(HEAL_GREEN, glow * 0.14)
          allyFront.fillEllipse(0, -16, 30, 36)
          allyFront.fillStyle(0xffffff, glow * 0.12)
          allyFront.fillCircle(0, -16, 9 + glow * 4)
        }

        for (const d of drops) {
          const bt = clamp((t - d.delay) / 700)
          if (bt <= 0 || bt >= 1) continue
          const rise = Math.sin(Math.PI * bt)
          drawBubble(
            allyFront,
            d.x + Math.sin(bt * 9 + d.delay) * 3,
            GROUND_Y - 6 - bt * 40,
            d.size + rise,
            rise * 0.8
          )
        }
      },
      onComplete: () => {
        if (allyBack.active) allyBack.destroy()
        if (allyFront.active) allyFront.destroy()
      }
    })
  }
}
