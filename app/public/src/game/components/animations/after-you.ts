import Phaser, { type GameObjects } from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type { DebugScene } from "../../scenes/debug-scene"
import type GameScene from "../../scenes/game-scene"
import {
  getQuadraticBezierPoint,
  getShadowWorldCenter,
  getSpriteVerticalAnchors,
  interpolateColor,
  isBoardCell
} from "./helpers"

const DURATION = 1700
const CASTER_POP_END = 400
const TRAVEL_START = 380
const TRAVEL_END = 880
const CONTACT_START = 860
const FLASH_END = 1120
const RAY_END = 1250
const DING_FADE_END = 1400
const GLOW_START = 900
const GLOW_END = 1500
const RISE_START = 950
const RISE_STEP = 70
const RISE_END = 1600

const GOLD = 0xffd24a
const GOLD_CORE = 0xfff6c8
const BLUE = 0x6fc3ff
const BLUE_CORE = 0xe3f4ff
const WARM_FLASH = 0xffe9a8
const WHITE = 0xffffff

const HALO_TEXTURE = "after-you-halo"
const STAR_TEXTURE = "after-you-star"
const RAY_TEXTURE = "after-you-ray"

// Baked geometry inside the star texture: outer/inner radius of the 4-point star.
const STAR_RADIUS = 15
const HALO_RADIUS = 64
const RAY_LENGTH = 64

const TRAIL_COUNT = 10
const TRAIL_STEP = 0.035
const TRAIL_SHRINK = 0.85

const { Back, Cubic, Linear } = Phaser.Math.Easing

/** Oscillates between blue and gold while the star travels to the ally. */
function travelMix(progress: number) {
  return 0.5 + 0.5 * Math.sin(progress * Math.PI * 3 - Math.PI / 2)
}

function travelColors(progress: number) {
  const mix = travelMix(progress)
  return {
    body: interpolateColor(BLUE, GOLD, mix),
    core: interpolateColor(BLUE_CORE, GOLD_CORE, mix)
  }
}

/** Point just above a Pokemon's head, with a shadow-center fallback. */
function headAnchor(
  sprite: GameObjects.Sprite | undefined,
  center: { x: number; y: number }
) {
  const anchors = getSpriteVerticalAnchors(sprite)
  const top = anchors ? anchors.top : center.y - CELL_HEIGHT * 0.62
  return { x: center.x, y: top + CELL_HEIGHT * 0.18 }
}

function fillCanvasStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outer: number,
  inner: number
) {
  ctx.beginPath()
  for (let index = 0; index < 8; index++) {
    const radius = index % 2 === 0 ? outer : inner
    const angle = (index * Math.PI) / 4 - Math.PI / 2
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    if (index === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
}

/**
 * Soft, blend-friendly sprites are pre-rendered once per scene so the cast
 * reads as light instead of flat polygons: a radial halo, a glowing star and
 * a tapered ray.
 */
type AbilityScene = GameScene | DebugScene

function ensureAfterYouTextures(scene: AbilityScene) {
  if (!scene.textures.exists(HALO_TEXTURE)) {
    const size = HALO_RADIUS * 2
    const halo = scene.textures.createCanvas(HALO_TEXTURE, size, size)
    if (halo) {
      const gradient = halo.context.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        HALO_RADIUS
      )
      gradient.addColorStop(0, "rgba(255,255,255,0.9)")
      gradient.addColorStop(0.4, "rgba(255,255,255,0.45)")
      gradient.addColorStop(1, "rgba(255,255,255,0)")
      halo.context.fillStyle = gradient
      halo.context.fillRect(0, 0, size, size)
      halo.refresh()
    }
  }
  if (!scene.textures.exists(STAR_TEXTURE)) {
    const size = STAR_RADIUS * 4
    const star = scene.textures.createCanvas(STAR_TEXTURE, size, size)
    if (star) {
      const center = size / 2
      const gradient = star.context.createRadialGradient(
        center,
        center,
        0,
        center,
        center,
        size / 2
      )
      gradient.addColorStop(0, "rgba(255,255,255,0.6)")
      gradient.addColorStop(0.45, "rgba(255,255,255,0.18)")
      gradient.addColorStop(1, "rgba(255,255,255,0)")
      star.context.fillStyle = gradient
      star.context.fillRect(0, 0, size, size)
      star.context.fillStyle = "#ffffff"
      fillCanvasStar(
        star.context,
        center,
        center,
        STAR_RADIUS,
        STAR_RADIUS * 0.33
      )
      star.refresh()
    }
  }
  if (!scene.textures.exists(RAY_TEXTURE)) {
    const ray = scene.textures.createCanvas(RAY_TEXTURE, RAY_LENGTH, 24)
    if (ray) {
      const gradient = ray.context.createLinearGradient(0, 0, RAY_LENGTH, 0)
      gradient.addColorStop(0, "rgba(255,255,255,0.9)")
      gradient.addColorStop(0.6, "rgba(255,255,255,0.35)")
      gradient.addColorStop(1, "rgba(255,255,255,0)")
      ray.context.fillStyle = gradient
      ray.context.beginPath()
      ray.context.moveTo(0, 12 - 9)
      ray.context.lineTo(RAY_LENGTH, 12 - 1.5)
      ray.context.lineTo(RAY_LENGTH, 12 + 1.5)
      ray.context.lineTo(0, 12 + 9)
      ray.context.closePath()
      ray.context.fill()
      ray.refresh()
    }
  }
  return (
    scene.textures.exists(HALO_TEXTURE) &&
    scene.textures.exists(STAR_TEXTURE) &&
    scene.textures.exists(RAY_TEXTURE)
  )
}

type SoftImage = GameObjects.Image

function makeSoftImage(
  scene: AbilityScene,
  texture: string,
  depth: number,
  rayOrigin = false
): SoftImage {
  const image = scene.add
    .image(0, 0, texture)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(depth)
    .setVisible(false)
  if (rayOrigin) image.setOrigin(0, 0.5)
  scene.abilitiesVfxGroup?.add(image)
  return image
}

/** Places a star sprite: size is the 4-point outer radius in pixels. */
function placeStar(
  image: SoftImage,
  x: number,
  y: number,
  size: number,
  tint: number,
  alpha: number,
  rotation = 0
) {
  if (alpha <= 0 || size <= 0) {
    image.setVisible(false)
    return
  }
  image
    .setPosition(x, y)
    .setScale(size / STAR_RADIUS)
    .setTint(tint)
    .setAlpha(Math.min(1, alpha))
    .setRotation(rotation)
    .setVisible(true)
}

export const afterYouAnimation: AbilityAnimation = (
  args: AbilityAnimationArgs
) => {
  const { scene, positionX, positionY, targetX, targetY, flip, ap, delay } =
    args
  if (
    !isBoardCell(positionX, positionY) ||
    !isBoardCell(targetX, targetY) ||
    (positionX === targetX && positionY === targetY)
  ) {
    return
  }
  if (!ensureAfterYouTextures(scene)) return

  const casterSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.active &&
      pokemon.positionX === positionX &&
      pokemon.positionY === positionY
  )
  const targetSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.active &&
      pokemon.positionX === targetX &&
      pokemon.positionY === targetY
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
  const casterCenter = casterSprite?.shadow?.active
    ? getShadowWorldCenter(casterSprite.shadow)
    : { x: casterCellX, y: casterCellY + CELL_HEIGHT * 0.12 }
  const targetCenter = targetSprite?.shadow?.active
    ? getShadowWorldCenter(targetSprite.shadow)
    : { x: targetCellX, y: targetCellY + CELL_HEIGHT * 0.12 }
  const casterHead = headAnchor(casterSprite?.sprite, casterCenter)
  const targetHead = headAnchor(targetSprite?.sprite, targetCenter)
  const sizeScale = 1 + Math.min(1000, Math.max(0, ap)) / 4000

  // Soft layers: halo/flash/glow sit below the Pokemon, stars/rays above.
  const flash = makeSoftImage(scene, HALO_TEXTURE, DEPTH.ABILITY_BELOW_POKEMON)
  const glow = makeSoftImage(scene, HALO_TEXTURE, DEPTH.ABILITY_BELOW_POKEMON)
  const glowCore = makeSoftImage(
    scene,
    HALO_TEXTURE,
    DEPTH.ABILITY_BELOW_POKEMON
  )
  const sparkles = Array.from({ length: 3 }, () =>
    makeSoftImage(scene, STAR_TEXTURE, DEPTH.BOOST_FRONT)
  )
  const trail = Array.from({ length: TRAIL_COUNT }, () =>
    makeSoftImage(scene, STAR_TEXTURE, DEPTH.BOOST_FRONT)
  )
  const star = makeSoftImage(scene, STAR_TEXTURE, DEPTH.BOOST_FRONT)
  const starCore = makeSoftImage(scene, STAR_TEXTURE, DEPTH.BOOST_FRONT)
  const ding = makeSoftImage(scene, STAR_TEXTURE, DEPTH.BOOST_FRONT)
  const dingCore = makeSoftImage(scene, STAR_TEXTURE, DEPTH.BOOST_FRONT)
  const rays = Array.from({ length: 8 }, () =>
    makeSoftImage(scene, RAY_TEXTURE, DEPTH.BOOST_FRONT, true)
  )
  const rising = Array.from({ length: 4 }, () =>
    makeSoftImage(scene, STAR_TEXTURE, DEPTH.BOOST_FRONT)
  )
  const effects: GameObjects.GameObject[] = [
    flash,
    glow,
    glowCore,
    ...sparkles,
    ...trail,
    star,
    starCore,
    ding,
    dingCore,
    ...rays,
    ...rising
  ]

  const flight = {
    start: casterHead,
    control: {
      x: (casterHead.x + targetHead.x) / 2,
      y:
        Math.min(casterHead.y, targetHead.y) -
        CELL_HEIGHT * 0.55 +
        Math.abs(casterHead.x - targetHead.x) * 0.08
    },
    end: targetHead
  }

  let completed = false
  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, delay ?? 0),
    onUpdate: (counter) => {
      if (!flash.active) return
      const time = counter.getValue() ?? 0

      // Caster anticipation: small sparkles around the head, then the star pops.
      const anticipation =
        Linear(time / 120) *
        Math.max(0, 1 - Math.max(0, time - 300) / (CASTER_POP_END + 150))
      const sparkleOffsets = [
        [-15, -4],
        [13, -9],
        [-1, -16]
      ]
      sparkles.forEach((image, index) => {
        const twinkle = 0.55 + 0.45 * Math.sin(time * 0.02 + index * 2.1)
        placeStar(
          image,
          casterHead.x + sparkleOffsets[index][0],
          casterHead.y + sparkleOffsets[index][1],
          4 * sizeScale,
          travelColors(time / CASTER_POP_END).body,
          anticipation * twinkle
        )
      })

      const pop = Back.Out(Linear(Math.min(1, time / CASTER_POP_END)))
      const travelTint = travelColors(Math.min(1, time / CASTER_POP_END))

      if (time < TRAVEL_START) {
        const bob = Math.sin(time * 0.008) * 2
        placeStar(
          star,
          casterHead.x,
          casterHead.y - bob,
          10 * sizeScale * pop,
          travelTint.body,
          pop
        )
        placeStar(
          starCore,
          casterHead.x,
          casterHead.y - bob,
          5.5 * sizeScale * pop,
          travelTint.core,
          pop
        )
      } else {
        // Travel: eased arc from the caster's head to the ally's head,
        // shifting between blue and gold, with a smooth light trail.
        const progress = Cubic.InOut(
          Linear(
            Math.min(1, (time - TRAVEL_START) / (TRAVEL_END - TRAVEL_START))
          )
        )
        const fade =
          Math.min(1, progress / 0.12) * Math.min(1, (1 - progress) / 0.16)
        const point = getQuadraticBezierPoint(flight, progress)
        const rotation = progress * Math.PI * 0.5
        for (let index = 0; index < TRAIL_COUNT; index++) {
          const trailProgress = progress - (index + 1) * TRAIL_STEP
          const image = trail[index]
          if (trailProgress <= 0 || fade <= 0) {
            image.setVisible(false)
            continue
          }
          const trailPoint = getQuadraticBezierPoint(flight, trailProgress)
          placeStar(
            image,
            trailPoint.x,
            trailPoint.y,
            6.5 * Math.pow(TRAIL_SHRINK, index + 1) * sizeScale,
            travelColors(trailProgress).body,
            fade * Math.pow(0.82, index + 1),
            rotation
          )
        }
        placeStar(
          star,
          point.x,
          point.y,
          10 * sizeScale,
          travelColors(progress).body,
          fade,
          rotation
        )
        placeStar(
          starCore,
          point.x,
          point.y,
          5.5 * sizeScale,
          travelColors(progress).core,
          fade,
          rotation
        )
      }

      // Contact: warm flash and glow behind the ally.
      const flashProgress = (time - CONTACT_START) / (FLASH_END - CONTACT_START)
      if (flashProgress > 0 && flashProgress < 1) {
        const envelope =
          Math.min(1, flashProgress / 0.12) *
          (flashProgress < 0.3 ? 1 : Math.max(0, (1 - flashProgress) / 0.7))
        const radius = CELL_WIDTH * (0.22 + 0.5 * Cubic.Out(flashProgress))
        flash
          .setPosition(targetCenter.x, targetCenter.y - CELL_HEIGHT * 0.18)
          .setScale(radius / HALO_RADIUS)
          .setTint(WARM_FLASH)
          .setAlpha(envelope * 0.38)
          .setVisible(true)
      } else {
        flash.setVisible(false)
      }
      const glowProgress = (time - GLOW_START) / (GLOW_END - GLOW_START)
      if (glowProgress > 0 && glowProgress < 1) {
        const envelope =
          Math.min(1, glowProgress / 0.2) *
          Math.min(1, (1 - glowProgress) / 0.35)
        glow
          .setPosition(targetCenter.x, targetCenter.y - CELL_HEIGHT * 0.2)
          .setScale((CELL_WIDTH * 0.42) / HALO_RADIUS)
          .setTint(GOLD)
          .setAlpha(envelope * 0.3)
          .setVisible(true)
        glowCore
          .setPosition(targetCenter.x, targetCenter.y - CELL_HEIGHT * 0.2)
          .setScale((CELL_WIDTH * 0.26) / HALO_RADIUS)
          .setTint(GOLD_CORE)
          .setAlpha(envelope * 0.26)
          .setVisible(true)
      } else {
        glow.setVisible(false)
        glowCore.setVisible(false)
      }

      // Contact: tapered rays fanning out and the "ding" star above the ally.
      const rayProgress =
        (time - CONTACT_START - 20) / (RAY_END - CONTACT_START - 20)
      if (rayProgress > 0 && rayProgress < 1) {
        const envelope =
          Math.min(1, rayProgress / 0.15) * Math.max(0, (1 - rayProgress) / 0.4)
        const inner = 12 + 34 * Cubic.Out(rayProgress)
        const outer = inner + 24 * (1 - 0.4 * rayProgress)
        const fan = 0.18 * Cubic.Out(rayProgress)
        rays.forEach((image, index) => {
          const angle = (index * Math.PI) / 4 + Math.PI / 8 + fan
          const mid = (inner + outer) / 2
          image
            .setPosition(
              targetCenter.x + Math.cos(angle) * inner,
              targetCenter.y - CELL_HEIGHT * 0.18 + Math.sin(angle) * inner
            )
            .setRotation(angle)
            .setScale((outer - inner) / RAY_LENGTH, (5 - 2 * rayProgress) / 20)
            .setTint(index % 2 === 0 ? WHITE : GOLD)
            .setAlpha(envelope * 0.85)
            .setVisible(true)
        })
      } else {
        rays.forEach((image) => image.setVisible(false))
      }
      const dingIn = Back.Out(
        Linear(Math.max(0, Math.min(1, (time - CONTACT_START) / 160)))
      )
      if (time >= CONTACT_START && time < DING_FADE_END) {
        const settle =
          time < CONTACT_START + 220
            ? 1
            : 1.25 - 0.25 * Math.min(1, (time - CONTACT_START - 220) / 120)
        const alpha =
          Math.min(1, (time - CONTACT_START) / 60) *
          Math.min(1, (DING_FADE_END - time) / 250)
        const size = 14 * sizeScale * dingIn * settle
        placeStar(ding, targetHead.x, targetHead.y - 8, size, GOLD, alpha)
        placeStar(
          dingCore,
          targetHead.x,
          targetHead.y - 8,
          size * 0.55,
          WHITE,
          alpha
        )
      } else {
        ding.setVisible(false)
        dingCore.setVisible(false)
      }

      // Recovery cue: golden sparks rising around the ally (speed/PP buff).
      const riseOffsets = [
        [-16, 4],
        [14, 0],
        [-6, 10],
        [8, 12]
      ]
      rising.forEach((image, index) => {
        const start = RISE_START + index * RISE_STEP
        const rise = (time - start) / (RISE_END - start)
        if (rise <= 0 || rise >= 1) {
          image.setVisible(false)
          return
        }
        const [ox, oy] = riseOffsets[index]
        const alpha = Math.min(1, rise / 0.2) * (1 - rise) * 1.1
        placeStar(
          image,
          targetCenter.x + ox + Math.sin(rise * 6 + index) * 3,
          targetCenter.y + oy - 26 * Cubic.Out(rise),
          4 * sizeScale,
          GOLD,
          alpha
        )
      })
    },
    onComplete: () => {
      completed = true
      effects.forEach((effect) => effect.destroy())
    }
  })

  effects[0].once(Phaser.GameObjects.Events.DESTROY, () => {
    if (!completed) tween.stop()
  })
}
