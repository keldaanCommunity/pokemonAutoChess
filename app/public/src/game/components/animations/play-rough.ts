import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  drawHeart,
  findPokemonAt,
  getPokemonAnchors,
  isBoardCell
} from "./helpers"

// Timeline in ms from the cast; damage and charm are applied at the cast.
const DART_DURATION = 200
const CONTACT = DART_DURATION
// New puffs keep spawning so the cloud churns; each one stops at its full
// frame (3; frame 4 already shows the crosshatched dissolve) and fades out.
const PUFF_COUNT = 12
const PUFF_STAGGER = 32
const PUFF_FRAME_MS = 50
const PUFF_LAST_FRAME = 3
const PUFF_FADE = 150
const PUFF_LIFETIME = (PUFF_LAST_FRAME + 1) * PUFF_FRAME_MS + PUFF_FADE
const BITS_WINDOW = [60, 380]
const BIT_LIFETIME = 300
const LINES_WINDOW = [20, 440]
const LINE_LIFETIME = 90
const DURATION =
  CONTACT +
  Math.max(
    (PUFF_COUNT - 1) * PUFF_STAGGER + PUFF_LIFETIME,
    BITS_WINDOW[1] + 20 + BIT_LIFETIME
  )

// Mostly white like the references, with a few pink puffs for the Fairy type.
const WHITE_PUFF = "PUFF_WHITE"
const PINK_PUFF = "PUFF_PINK"
const PINK_PUFF_INDICES = [2, 6, 9]
const PINK = 0xff86b8
const PINK_DARK = 0xb8306a
const YELLOW = 0xffe040
const ORANGE = 0xe07818
const WHITE = 0xffffff

const DART_SIZE = 14
const DART_ARC = 18
const PUFF_SCALE = 2
const CLOUD_RX = 28
const CLOUD_RY = 17

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

export const playRoughAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  ap
}) => {
  if (!isBoardCell(targetX, targetY)) return
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const targetCell = transformEntityCoordinates(targetX, targetY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const targetSprite = findPokemonAt(pokemonsOnBoard, targetX, targetY)
  const cloudScale = Phaser.Math.Clamp(1 + (ap ?? 0) / 200, 1, 1.3)

  // Two big puffs on the target first, then puffs alternating between the
  // rim and the middle, spread around by the golden angle.
  const angleOffset = random(0, Math.PI * 2)
  const puffs = Array.from({ length: PUFF_COUNT }, (_, index) => {
    const angle = angleOffset + index * 2.4 + random(-0.3, 0.3)
    const reach =
      index < 2
        ? random(0, 0.3)
        : index % 2 === 0
          ? random(0.75, 1.1)
          : random(0.3, 0.6)
    return {
      key: PINK_PUFF_INDICES.includes(index) ? PINK_PUFF : WHITE_PUFF,
      start: CONTACT + index * PUFF_STAGGER,
      offsetX: Math.cos(angle) * CLOUD_RX * reach,
      offsetY: Math.sin(angle) * CLOUD_RY * reach + 2,
      scale: PUFF_SCALE * (index < 2 ? 1.15 : random(0.8, 1.05)),
      flipX: Math.random() < 0.5,
      phase: random(0, Math.PI * 2)
    }
  })
  const bitCount = 10
  const bits = Array.from({ length: bitCount }, (_, index) => {
    const angle = (index / bitCount) * Math.PI * 2 + random(-0.25, 0.25)
    return {
      heart: index % 3 === 1,
      start:
        CONTACT +
        Phaser.Math.Linear(
          BITS_WINDOW[0],
          BITS_WINDOW[1],
          index / (bitCount - 1)
        ) +
        random(-20, 20),
      dx: Math.cos(angle),
      dy: Math.sin(angle) * 0.8,
      from: random(0.7, 0.95),
      reach: random(18, 30),
      size: index % 3 === 1 ? random(11, 13) : random(5, 7),
      spin: random(-6, 6)
    }
  })
  // Speed lines flick across the cloud edges, alternating sides.
  const lineCount = 7
  const lines = Array.from({ length: lineCount }, (_, index) => ({
    start:
      CONTACT +
      Phaser.Math.Linear(
        LINES_WINDOW[0],
        LINES_WINDOW[1],
        index / (lineCount - 1)
      ),
    side: index % 2 === 0 ? 1 : -1,
    offsetY: random(-CLOUD_RY - 8, CLOUD_RY + 6),
    length: random(18, 32)
  }))
  // Shuffle the bits so hearts and stars do not leave in a fixed order.
  Phaser.Utils.Array.Shuffle(bits)

  // Sprites are created before the graphics so stars and lines draw above
  // them, in spawn order so each new puff covers the older ones.
  const atlas = scene.textures.get("abilities")
  const visiblePuffs = puffs.filter((puff) => atlas.has(`${puff.key}/000.png`))
  const puffSprites = visiblePuffs.map((puff) =>
    scene.add
      .image(0, 0, "abilities", `${puff.key}/000.png`)
      .setOrigin(0.5)
      .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
      .setFlipX(puff.flipX)
      .setVisible(false)
  )

  const [front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: DURATION,
    delay,
    companions: puffSprites,
    onUpdate: (elapsed) => {
      const caster = getPokemonAnchors(casterSprite, {
        x: casterCell[0],
        y: casterCell[1]
      })
      const target = getPokemonAnchors(targetSprite, {
        x: targetCell[0],
        y: targetCell[1]
      })
      const cloud = { x: target.x, y: target.center }
      drawDart(elapsed, { x: caster.x, y: caster.center }, cloud)
      updatePuffs(elapsed, cloud)
      drawLines(elapsed, cloud)
      drawBits(elapsed, cloud)
    }
  })

  /** A pink heart flies from the caster to the target on a low arc. */
  const drawDart = (elapsed: number, from: Point, to: Point) => {
    const p = elapsed / DART_DURATION
    if (p < 0 || p >= 1) return
    const at = (t: number) => {
      const eased = Phaser.Math.Easing.Sine.In(t)
      return {
        x: Phaser.Math.Linear(from.x, to.x, eased),
        y:
          Phaser.Math.Linear(from.y, to.y, eased) -
          Math.sin(t * Math.PI) * DART_ARC
      }
    }
    const grow = 0.6 + 0.4 * clamp01(p / 0.3)
    for (const [lag, alpha, size] of [
      [0.18, 0.35, 0.5],
      [0.09, 0.6, 0.7]
    ]) {
      const trail = at(Math.max(0, p - lag))
      drawHeart(
        front,
        trail.x,
        trail.y,
        DART_SIZE * size,
        alpha,
        PINK,
        PINK_DARK
      )
    }
    const head = at(p)
    drawHeart(front, head.x, head.y, DART_SIZE * grow, 1, PINK, PINK_DARK)
  }

  /** Each puff plays its own frames from the cast clock, following the target. */
  const updatePuffs = (elapsed: number, cloud: Point) => {
    puffSprites.forEach((sprite, index) => {
      const puff = visiblePuffs[index]
      const age = elapsed - puff.start
      if (age < 0 || age >= PUFF_LIFETIME) {
        sprite.setVisible(false)
        return
      }
      const frame = Math.min(PUFF_LAST_FRAME, Math.floor(age / PUFF_FRAME_MS))
      const fade = clamp01(
        (age - (PUFF_LAST_FRAME + 1) * PUFF_FRAME_MS) / PUFF_FADE
      )
      // Each puff jostles and swells a little so the cloud keeps boiling.
      const wobble = elapsed * 0.03 + puff.phase
      sprite
        .setVisible(true)
        .setFrame(`${puff.key}/${String(frame).padStart(3, "0")}.png`)
        .setAlpha(1 - fade * fade)
        .setScale(puff.scale * cloudScale * (1 + Math.sin(wobble * 0.8) * 0.07))
        .setPosition(
          cloud.x + (puff.offsetX + Math.sin(wobble) * 2.5) * cloudScale,
          cloud.y + (puff.offsetY + Math.cos(wobble * 1.3) * 2) * cloudScale
        )
    })
  }

  /** Comic stars and small hearts burst out of the cloud edge and spin away. */
  const drawBits = (elapsed: number, cloud: Point) => {
    for (const bit of bits) {
      const p = (elapsed - bit.start) / BIT_LIFETIME
      if (p < 0 || p >= 1) continue
      const travel = Phaser.Math.Easing.Cubic.Out(p)
      const distance = (bit.from + travel * 0.6) * CLOUD_RX * cloudScale
      const x = cloud.x + bit.dx * (distance + travel * bit.reach)
      const y =
        cloud.y +
        bit.dy * (distance * (CLOUD_RY / CLOUD_RX) + travel * bit.reach) +
        p * p * 8
      const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3
      const pop = p < 0.15 ? 0.5 + (p / 0.15) * 0.5 : 1
      if (bit.heart) {
        drawHeart(front, x, y, bit.size * pop, alpha, PINK, PINK_DARK)
      } else {
        drawStar(front, x, y, bit.size * pop, bit.spin * p, alpha)
      }
    }
  }

  /** Short white streaks crossing the cloud edges, flicking outward. */
  const drawLines = (elapsed: number, cloud: Point) => {
    for (const line of lines) {
      const p = (elapsed - line.start) / LINE_LIFETIME
      if (p < 0 || p >= 1) continue
      const edge = CLOUD_RX * cloudScale + 10
      const inner = cloud.x + line.side * (edge - 14 + p * 16)
      const length = line.length * (1 - p * 0.4)
      const x = line.side > 0 ? inner : inner - length
      const y = Math.round((cloud.y + line.offsetY) / 2) * 2
      const alpha = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4
      front.fillStyle(PINK_DARK, 0.5 * alpha)
      front.fillRect(x, y + 2, length, 2)
      front.fillStyle(WHITE, alpha)
      front.fillRect(x, y, length, 3)
    }
  }
}

/** Yellow four-point star with an orange outline, rotated by `angle`. */
function drawStar(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  angle: number,
  alpha: number
) {
  // drawFourPointStar is axis-aligned: spin it by drawing in a rotated frame.
  graphics.save()
  graphics.translateCanvas(x, y)
  graphics.rotateCanvas(angle)
  drawFourPointStar(graphics, 0, 0, size + 2, ORANGE, alpha)
  drawFourPointStar(graphics, 0, 0, size, YELLOW, alpha)
  graphics.restore()
}
