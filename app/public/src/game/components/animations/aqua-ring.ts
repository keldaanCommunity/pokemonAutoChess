import Phaser from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { logger } from "../../../../../utils/logger"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawWaterBubble,
  getBoardBounds,
  getSurgeAllies,
  isBoardCellObject
} from "./helpers"

export const AQUA_RING_DURATION = 1450
const EXPANSION_DURATION = 350
const ARRIVAL_TIMEOUT = 2500
const RING_SCALE = 0.855
const BUBBLE_DURATION = 750
const BUBBLE_STAGGER = 22
const BUBBLE_COUNT = 4
const SEGMENTS = 64
const TAU = Math.PI * 2

export const aquaRingAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  data
}) => {
  if (!isBoardCellObject(data?.destination)) return

  const [x, y] = transformEntityCoordinates(
    data.destination.x,
    data.destination.y,
    flip
  )
  const radiusX = CELL_WIDTH * 1.51
  const radiusY = CELL_HEIGHT * 1.35
  const caster =
    typeof data.casterId === "string"
      ? pokemonsOnBoard.find((pokemon) => pokemon.id === data.casterId)
      : pokemonsOnBoard.find(
          (pokemon) =>
            pokemon.positionX === positionX && pokemon.positionY === positionY
        )
  const allies = getSurgeAllies(data, data.destination.x, data.destination.y)
    .filter(
      (ally) =>
        Math.abs(ally.x - data.destination.x) <= 1 &&
        Math.abs(ally.y - data.destination.y) <= 1
    )
    .map((ally) => {
      const [allyX, allyY] = transformEntityCoordinates(ally.x, ally.y, flip)
      const distance = Math.min(
        1,
        Math.hypot(
          (allyX - x) / (radiusX * RING_SCALE),
          (allyY - y) / (radiusY * RING_SCALE)
        )
      )
      return {
        x: allyX,
        y: allyY,
        contact: EXPANSION_DURATION * (1 - Math.sqrt(1 - distance))
      }
    })
  const bounds = getBoardBounds(flip)
  const water = scene.add.graphics().setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const bubbles = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const maskShape = scene.add.graphics().setVisible(false)
  maskShape
    .fillStyle(0xffffff)
    .fillRect(bounds.x, bounds.y, bounds.width, bounds.height)
  const canvasMask =
    scene.renderer.type === Phaser.CANVAS
      ? maskShape.createGeometryMask()
      : null
  if (canvasMask) {
    water.setMask(canvasMask)
  } else {
    water.enableFilters()
    water.filters?.external.addMask(maskShape, false, scene.cameras.main)
  }
  scene.abilitiesVfxGroup?.add(water)

  let tween: Phaser.Tweens.Tween | undefined
  const start = () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, waitForArrival)
    tween = scene.tweens.addCounter({
      from: 0,
      to: AQUA_RING_DURATION,
      duration: AQUA_RING_DURATION,
      onUpdate: (counter) => {
        if (!water.active || !bubbles.active) return
        const time = counter.getValue() ?? 0
        const fade =
          Phaser.Math.Clamp(time / 180, 0, 1) *
          Phaser.Math.Clamp((AQUA_RING_DURATION - time) / 400, 0, 1)
        const expansion = Phaser.Math.Easing.Quadratic.Out(
          Phaser.Math.Clamp(time / EXPANSION_DURATION, 0, 1)
        )
        const flow = time * 0.006
        const breathing = Math.sin(time * 0.004) * 4
        const point = (angle: number, edge: number, scale = 1) => {
          const ripple =
            Math.sin(angle * 5 - flow * 1.8) * 3 +
            Math.sin(angle * 9 - flow * 1.3) * 2
          return new Phaser.Math.Vector2(
            x +
              Math.cos(angle) *
                (radiusX + breathing + ripple + edge) *
                expansion *
                RING_SCALE *
                scale,
            y +
              Math.sin(angle) *
                (radiusY + breathing + ripple + edge) *
                expansion *
                RING_SCALE *
                scale
          )
        }
        const halfWidth = (angle: number) =>
          10 + Math.sin(angle * 6 - flow * 2) * 2.5

        water.clear()
        for (const scale of [0.6, 1]) {
          const opacity = fade * (scale === 1 ? 1 : 0.75)
          for (let i = 0; i < SEGMENTS; i++) {
            const a = (i / SEGMENTS) * TAU
            const b = ((i + 1) / SEGMENTS) * TAU
            const widthA = halfWidth(a)
            const widthB = halfWidth(b)
            water.fillStyle(0x218fae, opacity * 0.6)
            water.fillPoints(
              [
                point(a, -widthA, scale),
                point(a, widthA, scale),
                point(b, widthB, scale),
                point(b, -widthB, scale)
              ],
              true
            )
            water.fillStyle(0x43c5ec, opacity * 0.72)
            water.fillPoints(
              [
                point(a, -widthA * 0.7, scale),
                point(a, widthA * 0.65, scale),
                point(b, widthB * 0.65, scale),
                point(b, -widthB * 0.7, scale)
              ],
              true
            )
          }
          const highlights = scale === 1 ? 12 : 8
          for (let i = 0; i < highlights; i++) {
            const start =
              (i / highlights) * TAU + flow * (0.32 + (i % 3) * 0.04)
            const length = 0.19 + (i % 3) * 0.04
            const edge = (i % 2 === 0 ? -1 : 1) * (2 + (i % 3))
            const upper: Phaser.Math.Vector2[] = []
            const lower: Phaser.Math.Vector2[] = []
            for (let j = 0; j <= 6; j++) {
              const progress = j / 6
              const angle = start + length * progress
              const drift = edge + (progress - 0.5) * 4
              const width = Math.sin(progress * Math.PI) * (2.1 + (i % 2) * 1.2)
              upper.push(point(angle, drift + width, scale))
              lower.push(point(angle, drift - width, scale))
            }
            water.fillStyle(i % 3 ? 0xb1f4ff : 0xffffff, opacity * 0.8)
            water.fillPoints([...upper, ...lower.reverse()], true)
          }
        }
        for (let i = 0; i < 12; i++) {
          const phase = (time * (0.00055 + (i % 3) * 0.00012) + i * 0.137) % 1
          const angle = (i / 12) * TAU + time * 0.00066
          const p = point(angle, 3 + phase * 12)
          const alpha = fade * Math.sin(phase * Math.PI)
          water.fillStyle(0x68dff3, alpha * 0.6)
          water.fillEllipse(p.x, p.y, 3 + (i % 3), 5 + (i % 3))
          water.fillStyle(0xe4ffff, alpha * 0.8)
          water.fillCircle(p.x - 0.5, p.y - 1, 0.8)
        }
        bubbles.clear()
        for (const ally of allies) {
          const age = time - ally.contact
          if (
            age < 0 ||
            age > BUBBLE_DURATION + (BUBBLE_COUNT - 1) * BUBBLE_STAGGER
          )
            continue
          for (let i = 0; i < BUBBLE_COUNT; i++) {
            const progress = Phaser.Math.Clamp(
              (age - i * BUBBLE_STAGGER) / BUBBLE_DURATION,
              0,
              1
            )
            if (progress === 0 || progress === 1) continue
            const alpha = Math.sin(progress * Math.PI)
            const bubbleX =
              ally.x + (i - 1.5) * 11 + Math.sin(progress * 3 + i) * 2
            const bubbleY = ally.y - 20 - progress * (18 + (i % 2) * 7)
            const radius = 5 + (i % 2)
            bubbles.fillStyle(0x43c5ec, alpha * 0.65)
            bubbles.fillCircle(bubbleX, bubbleY, radius)
            drawWaterBubble(bubbles, bubbleX, bubbleY, radius, alpha)
          }
        }
      },
      onComplete: () => water.destroy()
    })
  }
  const startedAt = scene.time.now + Math.max(0, delay)
  const waitForArrival = (time: number) => {
    if (time < startedAt) return
    if (
      !caster ||
      (caster.active && Math.hypot(caster.x - x, caster.y - y) < 2)
    ) {
      start()
    } else if (!caster.active) {
      water.destroy()
    } else if (time - startedAt >= ARRIVAL_TIMEOUT) {
      logger.warn("Aqua Ring animation cancelled: caster did not arrive")
      water.destroy()
    }
  }
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, waitForArrival)
  water.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, waitForArrival)
    tween?.stop()
    bubbles.destroy()
    canvasMask?.destroy()
    maskShape.destroy()
  })
}
