import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  findPokemonAt,
  getPokemonAnchors,
  getQuadraticBezierPoint,
  isBoardCell
} from "./helpers"

const random = Phaser.Math.FloatBetween

// Timeline in ms from the cast; damage is applied at the cast.
const PECKS = [60, 180, 300, 420]
// BUG_HIT: blue-white spiky ring, yellow star, green star, small green star.
const PECK_FRAMES = 4
const PECK_FRAME_MS = 50
const PECK_SCALE = 2
const CRUMBS_PER_PECK = 5
const CRUMB_LIFE = 280
// px/s²
const CRUMB_GRAVITY = 320
const DURATION = 760

// Berry stolen: a few crumbs arc back into the caster, then a small pop.
const EAT_START = 500
const EAT_CRUMBS = 4
const EAT_STAGGER = 35
const EAT_TRAVEL = 250
const EAT_POP = 130
const EAT_DURATION =
  EAT_START + (EAT_CRUMBS - 1) * EAT_STAGGER + EAT_TRAVEL + EAT_POP

const GOLD = 0xd8a838
const GOLD_LIGHT = 0xf8e070
const BROWN = 0x5a3810
const CREAM = 0xfff4c0

interface Crumb {
  angle: number
  reach: number
  size: number
}

/** A pixel crumb on the 2 px grid: dark outline, gold body, light corner. */
function drawCrumb(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  alpha: number
) {
  if (alpha <= 0) return
  const left = Math.round((x - size / 2) / 2) * 2
  const top = Math.round((y - size / 2) / 2) * 2
  graphics.fillStyle(BROWN, alpha * alpha)
  graphics.fillRect(left - 2, top - 2, size + 4, size + 4)
  graphics.fillStyle(GOLD, alpha)
  graphics.fillRect(left, top, size, size)
  graphics.fillStyle(GOLD_LIGHT, alpha)
  graphics.fillRect(left, top, 2, 2)
}

export const bugBiteAnimation: AbilityAnimation = ({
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
  if (!isBoardCell(targetX, targetY)) return
  const berry = data?.berry === true
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const targetCell = transformEntityCoordinates(targetX, targetY, flip)
  const targetSprite = findPokemonAt(pokemonsOnBoard, targetX, targetY)

  // Pecks alternate sides of the body, upper and middle height.
  const firstSide = Math.random() < 0.5 ? -1 : 1
  const pecks = PECKS.map((start, index) => {
    const side = index % 2 === 0 ? firstSide : -firstSide
    return {
      start,
      side,
      offsetX: side * random(4, 15),
      height: random(0.3, 0.75),
      flipX: Math.random() < 0.5,
      crumbs: Array.from(
        { length: CRUMBS_PER_PECK },
        (): Crumb => ({
          // Thrown outward on the peck's side and upward.
          angle: -Math.PI / 2 + side * random(0.3, 1.5) + random(-0.25, 0.25),
          reach: random(18, 32),
          size: Math.random() < 0.4 ? 6 : 4
        })
      )
    }
  })
  const eaten = berry
    ? Array.from({ length: EAT_CRUMBS }, (_, index) => ({
        start: EAT_START + index * EAT_STAGGER,
        offsetX: random(-10, 10),
        lift: random(28, 44),
        size: 6
      }))
    : []

  const peckSprites = pecks.map((peck) =>
    scene.add
      .image(0, 0, "abilities", "BUG_HIT/000.png")
      .setOrigin(0.5)
      .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
      .setFlipX(peck.flipX)
      .setVisible(false)
  )

  const [front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: berry ? EAT_DURATION : DURATION,
    delay,
    companions: peckSprites,
    onUpdate: (elapsed) => {
      const target = getPokemonAnchors(targetSprite, {
        x: targetCell[0],
        y: targetCell[1]
      })
      const peckPoint = (peck: (typeof pecks)[number]) => ({
        x: target.x + peck.offsetX,
        y: Phaser.Math.Linear(target.y, target.top, peck.height)
      })

      pecks.forEach((peck, index) => {
        const age = elapsed - peck.start
        const point = peckPoint(peck)
        const sprite = peckSprites[index]
        if (age < 0 || age >= PECK_FRAMES * PECK_FRAME_MS) {
          sprite.setVisible(false)
        } else {
          const frame = Math.floor(age / PECK_FRAME_MS)
          sprite
            .setVisible(true)
            .setFrame(`BUG_HIT/${String(frame).padStart(3, "0")}.png`)
            .setScale(PECK_SCALE)
            .setPosition(point.x, point.y)
        }

        if (age < 0 || age >= CRUMB_LIFE) return
        const life = age / CRUMB_LIFE
        // Fast burst that slows down, then falls; opaque until the last third.
        const travel = 1 - (1 - life) ** 2
        const fall = 0.5 * CRUMB_GRAVITY * (age / 1000) ** 2
        const alpha = 1 - clamp01((life - 0.65) / 0.35)
        for (const crumb of peck.crumbs) {
          drawCrumb(
            front,
            point.x + Math.cos(crumb.angle) * crumb.reach * travel,
            point.y + Math.sin(crumb.angle) * crumb.reach * travel + fall,
            crumb.size,
            alpha
          )
        }
      })

      if (!berry) return
      const caster = getPokemonAnchors(casterSprite, {
        x: casterCell[0],
        y: casterCell[1]
      })
      const mouth = { x: caster.x, y: caster.center }
      for (const crumb of eaten) {
        const progress = (elapsed - crumb.start) / EAT_TRAVEL
        if (progress < 0 || progress >= 1) continue
        const from = { x: target.x + crumb.offsetX, y: target.center }
        const control = {
          x: (from.x + mouth.x) / 2,
          y: Math.min(from.y, mouth.y) - crumb.lift
        }
        const eased = progress * progress * (3 - 2 * progress)
        const point = getQuadraticBezierPoint(
          { start: from, control, end: mouth },
          eased
        )
        drawCrumb(front, point.x, point.y, crumb.size, clamp01(progress / 0.15))
      }

      const popStart = eaten[eaten.length - 1].start + EAT_TRAVEL
      const pop = (elapsed - popStart) / EAT_POP
      if (pop >= 0 && pop < 1) {
        const alpha = 1 - pop * pop
        // Brown rim and cream core: gold alone vanishes on Combee's body.
        drawFourPointStar(front, mouth.x, mouth.y, 14 + pop * 8, BROWN, alpha)
        drawFourPointStar(front, mouth.x, mouth.y, 11 + pop * 7, CREAM, alpha)
        drawFourPointStar(front, mouth.x, mouth.y, 5 + pop * 3, GOLD, alpha)
      }
    }
  })
}
