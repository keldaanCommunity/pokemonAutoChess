import Phaser, { type GameObjects } from "phaser"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getPokemonAnchors,
  interpolateColor,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; the heal is applied at the cast.
const DURATION = 1150
const PUDDLE_GROW = 250
const PUDDLE_FADE = [850, 1150]
const PUDDLE_WIDTH = 74
const BLOOP_COUNT = 4
const BLOOP_LIFETIME = 260
const POP_LIFETIME = 150
const COAT_RISE = [120, 380]
const COAT_RINSE = [460, 800]
const COAT_ALPHA = 0.5
// Clean-water sheen once the coat is rinsed: the heal cue.
const SHEEN_RISE = [740, 800]
const SHEEN_FADE = [800, 950]
const SHEEN_ALPHA = 0.55
const BUBBLE_COUNT = 10
const BUBBLE_START = 140
const BUBBLE_STAGGER = 45
const RUNOFF_COUNT = 3
// Light cue of the Water Spring passive (+5 PP when an enemy casts).
const SPRING_DURATION = 650
const SPRING_BUBBLES = 4

const MUD_DARK = 0x4f3420
const MUD = 0x7a5230
const MUD_LIGHT = 0xa9784a
const MUD_SHEEN = 0xd8b688
const MUD_COAT = 0x6e4a2a
const CLEAN_SHEEN = 0xc8f6ff
const WATER_FILL = 0x68dff3
const WATER_EDGE = 0xbaf8ff

const random = Phaser.Math.FloatBetween

type Bubble = {
  start: number
  lifetime: number
  offsetX: number
  offsetY: number
  rise: number
  radius: number
  wobble: number
  phase: number
  /** 0 = clear water, 1 = thick mud; in between, murky water. */
  mud: number
  front: boolean
  droplets: number[]
}

function createBubbles(count: number, start: number, stagger: number) {
  // Evenly spread water-to-mud mixes, shuffled so neighbors differ.
  const mixes = Phaser.Utils.Array.Shuffle(
    Array.from({ length: count }, (_, index) => (index + random(0, 1)) / count)
  )
  return Array.from(
    { length: count },
    (_, index): Bubble => ({
      start: start + index * stagger + random(0, 30),
      lifetime: random(480, 620),
      offsetX: random(-26, 26),
      offsetY: random(-4, 5),
      rise: random(0, 1),
      radius: random(4, 7),
      wobble: random(2, 4),
      phase: random(0, Math.PI * 2),
      mud: mixes[index],
      front: index % 3 !== 0,
      droplets: [0, 1, 2].map(
        (i) => -Math.PI / 2 + (i - 1) * 0.9 + random(-0.25, 0.25)
      )
    })
  )
}

/** A bubble between clear water (`mud` 0, as drawWaterBubble) and thick mud (`mud` 1). */
function drawMixedBubble(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  mud: number
) {
  graphics.fillStyle(
    interpolateColor(WATER_FILL, MUD, mud),
    Phaser.Math.Linear(0.23, 0.8, mud) * alpha
  )
  graphics.fillCircle(x, y, radius)
  graphics.lineStyle(
    1.2,
    interpolateColor(WATER_EDGE, MUD_DARK, mud),
    Phaser.Math.Linear(0.78, 0.85, mud) * alpha
  )
  graphics.strokeCircle(x, y, radius)
  graphics.fillStyle(interpolateColor(0xf0ffff, MUD_SHEEN, mud), 0.88 * alpha)
  graphics.fillCircle(x - radius * 0.3, y - radius * 0.32, radius * 0.24)
}

/** Draws a rising bubble that wobbles up to `topY` and pops into a ring and droplets. */
function drawRisingBubble(
  layers: { back: GameObjects.Graphics; front: GameObjects.Graphics },
  bubble: Bubble,
  elapsed: number,
  x: number,
  y: number,
  topY: number
) {
  const t = (elapsed - bubble.start) / bubble.lifetime
  const graphics = bubble.front ? layers.front : layers.back
  const baseX = x + bubble.offsetX
  const startY = y + bubble.offsetY
  const endY = Phaser.Math.Linear((topY * 3 + y) / 4, topY - 16, bubble.rise)
  if (t >= 0 && t < 1) {
    const eased = Phaser.Math.Easing.Sine.Out(t)
    const bx = baseX + Math.sin(bubble.phase + t * 9) * bubble.wobble * t
    const by = Phaser.Math.Linear(startY, endY, eased)
    const radius = bubble.radius * (0.7 + 0.3 * clamp01(t * 3))
    const alpha = clamp01(t * 8)
    drawMixedBubble(graphics, bx, by, radius, alpha, bubble.mud)
  }
  const p = (elapsed - bubble.start - bubble.lifetime) / POP_LIFETIME
  if (p < 0 || p >= 1) return
  const popX = baseX + Math.sin(bubble.phase + 9) * bubble.wobble
  const ringRadius = bubble.radius * (1 + p * 1.2)
  layers.front.lineStyle(
    1,
    interpolateColor(WATER_EDGE, MUD_LIGHT, bubble.mud),
    0.8 * (1 - p)
  )
  layers.front.strokeCircle(popX, endY, ringRadius)
  for (const angle of bubble.droplets) {
    const distance = bubble.radius + p * 9
    layers.front.fillStyle(
      interpolateColor(0x8fd6ff, MUD, bubble.mud),
      0.9 * (1 - p)
    )
    layers.front.fillRect(
      Math.round(popX + Math.cos(angle) * distance) - 1,
      Math.round(endY + Math.sin(angle) * distance + p * p * 6) - 1,
      2,
      2
    )
  }
}

function getCaster({
  positionX,
  positionY,
  pokemonsOnBoard,
  flip
}: AbilityAnimationArgs) {
  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const sprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  return {
    sprite,
    anchors: () => getPokemonAnchors(sprite, { x: cellX, y: cellY }, 50)
  }
}

/** A few water bubbles rising from the caster, shown by the Water Spring passive. */
function waterSpringAnimation(args: AbilityAnimationArgs) {
  const caster = getCaster(args)
  const bubbles = createBubbles(SPRING_BUBBLES, 0, 70).map((bubble) => ({
    ...bubble,
    mud: 0,
    lifetime: random(380, 440),
    offsetX: bubble.offsetX * 0.7
  }))
  const [back, front] = addProceduralEffect(args.scene, {
    depths: [DEPTH.HIT_FX_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: SPRING_DURATION,
    delay: args.delay,
    onUpdate: (elapsed) => {
      const { x, y, top } = caster.anchors()
      for (const bubble of bubbles) {
        drawRisingBubble({ back, front }, bubble, elapsed, x, y, top + 10)
      }
    }
  })
}

export const mudBubbleAnimation: AbilityAnimation = (args) => {
  if (args.data?.waterSpring) return waterSpringAnimation(args)

  const { scene, delay } = args
  const caster = getCaster(args)
  // Created first so the mud coat, inserted after it, sits right above the image.
  const sheen = addPokemonTintOverlay(scene, caster.sprite, CLEAN_SHEEN)
  const overlay = addPokemonTintOverlay(scene, caster.sprite, MUD_COAT)

  const puddlePhase = random(0, Math.PI * 2)
  const bloops = Array.from({ length: BLOOP_COUNT }, (_, index) => {
    const angle = (index / BLOOP_COUNT) * Math.PI * 2 + random(-0.4, 0.4)
    const distance = random(17, 30)
    return {
      start: 60 + index * 55 + random(0, 30),
      offsetX: Math.cos(angle) * distance,
      offsetY: Math.sin(angle) * distance * GROUND_EFFECT_HEIGHT_RATIO,
      width: random(11, 15),
      specks: [0, 1, 2].map(() => ({
        angle: random(-Math.PI * 0.85, -Math.PI * 0.15),
        speed: random(0.05, 0.09)
      }))
    }
  })
  const bubbles = createBubbles(BUBBLE_COUNT, BUBBLE_START, BUBBLE_STAGGER)
  const runoffs = Array.from({ length: RUNOFF_COUNT }, (_, index) => ({
    start: COAT_RINSE[0] + 40 + index * 90 + random(0, 40),
    offsetX: random(-16, 16),
    height: random(0.3, 0.6)
  }))

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.HIT_FX_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    companions: [overlay, sheen],
    onUpdate: (elapsed) => {
      const { x, y, top } = caster.anchors()

      // Mud puddle spreading under the caster, then soaking into the ground.
      const grow = Phaser.Math.Easing.Back.Out(clamp01(elapsed / PUDDLE_GROW))
      const fade = clamp01(
        (elapsed - PUDDLE_FADE[0]) / (PUDDLE_FADE[1] - PUDDLE_FADE[0])
      )
      const puddleWidth = PUDDLE_WIDTH * grow * (1 - fade * 0.35)
      const puddleAlpha = clamp01(elapsed / 80) * (1 - fade)
      if (puddleWidth > 1 && puddleAlpha > 0) {
        const rx = puddleWidth / 2
        const ry = rx * GROUND_EFFECT_HEIGHT_RATIO
        drawSmokeCloud(
          ground,
          x,
          y + 1,
          rx,
          ry,
          MUD,
          0.85 * puddleAlpha,
          puddlePhase
        )
        ground.lineStyle(1, MUD_SHEEN, 0.5 * puddleAlpha)
        ground.strokeEllipse(x + rx * 0.15, y - ry * 0.25, rx * 0.9, ry * 0.5)
        ground.fillStyle(MUD_SHEEN, 0.55 * puddleAlpha)
        ground.fillRect(x - rx * 0.45, y - ry * 0.35, rx * 0.22, 1.5)
      }

      // Mud domes swelling on the puddle and bursting.
      for (const bloop of bloops) {
        const t = (elapsed - bloop.start) / BLOOP_LIFETIME
        const bx = x + bloop.offsetX
        const by = y + 1 + bloop.offsetY
        if (t >= 0 && t < 1) {
          const height = bloop.width * 0.55 * Phaser.Math.Easing.Sine.Out(t)
          ground.fillStyle(MUD_LIGHT, 0.95)
          ground.fillEllipse(bx, by - height / 2, bloop.width, height)
          ground.lineStyle(1.2, MUD_DARK, 0.9)
          ground.strokeEllipse(bx, by - height / 2, bloop.width, height)
          ground.fillStyle(MUD_SHEEN, 0.85)
          ground.fillRect(bx - bloop.width * 0.25, by - height * 0.8, 2, 1.5)
        }
        const p = (elapsed - bloop.start - BLOOP_LIFETIME) / 300
        if (p < 0 || p >= 1) continue
        ground.lineStyle(1.5, MUD_DARK, 0.7 * (1 - p))
        ground.strokeEllipse(
          bx,
          by,
          bloop.width * (1 + p * 1.4),
          bloop.width * (1 + p * 1.4) * GROUND_EFFECT_HEIGHT_RATIO
        )
        const age = p * 300
        for (const [index, speck] of bloop.specks.entries()) {
          front.fillStyle(index === 0 ? MUD_LIGHT : MUD, 0.95 * (1 - p))
          front.fillRect(
            Math.round(bx + Math.cos(speck.angle) * speck.speed * age) - 1,
            Math.round(
              by +
                Math.sin(speck.angle) * speck.speed * age +
                0.0003 * age * age
            ) - 1,
            2,
            2
          )
        }
      }

      // Mud coat rising from the feet, then rinsed from the top by the bubbles.
      const rise = clamp01(
        (elapsed - COAT_RISE[0]) / (COAT_RISE[1] - COAT_RISE[0])
      )
      const rinse = clamp01(
        (elapsed - COAT_RINSE[0]) / (COAT_RINSE[1] - COAT_RINSE[0])
      )
      const source = caster.sprite?.sprite
      syncPokemonTintOverlay(
        overlay,
        source,
        COAT_ALPHA * (1 - rinse * 0.6) * (source?.alpha ?? 1)
      )
      if (overlay?.visible) {
        const height = overlay.frame.realHeight
        const visibleTop = height * (1 - Phaser.Math.Easing.Sine.Out(rise))
        const rinsedTop = height * Phaser.Math.Easing.Sine.In(rinse)
        const cropTop = Math.max(visibleTop, rinsedTop)
        overlay.setCrop(
          0,
          cropTop,
          overlay.frame.realWidth,
          Math.max(0, height - cropTop)
        )
      }

      // Mud running off the body while it is rinsed.
      for (const runoff of runoffs) {
        const d = (elapsed - runoff.start) / 280
        if (d < 0 || d >= 1) continue
        const startY = Phaser.Math.Linear(top, y, runoff.height)
        const dropY = Phaser.Math.Linear(
          startY,
          y,
          Phaser.Math.Easing.Quadratic.In(d)
        )
        front.fillStyle(MUD, 0.9 * clamp01((1 - d) * 4))
        front.fillEllipse(x + runoff.offsetX, dropY, 3, 5)
      }

      for (const bubble of bubbles) {
        drawRisingBubble({ back, front }, bubble, elapsed, x, y, top)
      }

      // Clean and healed: a pale water sheen on the body.
      const sheenAlpha =
        SHEEN_ALPHA *
        clamp01((elapsed - SHEEN_RISE[0]) / (SHEEN_RISE[1] - SHEEN_RISE[0])) *
        (1 -
          clamp01((elapsed - SHEEN_FADE[0]) / (SHEEN_FADE[1] - SHEEN_FADE[0])))
      syncPokemonTintOverlay(sheen, source, sheenAlpha * (source?.alpha ?? 1))
    }
  })
}
