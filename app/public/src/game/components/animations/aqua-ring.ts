import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawFourPointStar,
  getShadowLocalCenter,
  getSurgeAllies,
  isBoardCellObject
} from "./helpers"

const DURATION = 1450

function drawWater(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  time: number,
  scale: number
) {
  const fade =
    Phaser.Math.Clamp(time / 180, 0, 1) *
    Phaser.Math.Clamp((DURATION - time) / 400, 0, 1)
  const rotation = time * 0.003
  for (let ring = 0; ring < 3; ring++) {
    const point = (i: number) => {
      const angle = (i / 32) * Math.PI * 2 + rotation
      const progress = ring + i / 32
      return {
        x: Math.cos(angle) * (34 - progress * 2) * scale,
        y:
          (-8 -
            progress * 18 +
            Math.sin(angle) * 7 +
            Math.sin(angle * 3) * 1.6) *
          scale,
        width:
          (3.5 + 0.9 * Math.sin(angle * 4 + ring * 2 + time * 0.004)) * scale
      }
    }
    let first = 0
    while (first < 32) {
      const layer =
        Math.sin(((first + 0.5) / 32) * Math.PI * 2 + rotation) < 0
          ? back
          : front
      let end = first + 1
      while (
        end < 32 &&
        Math.sin(((end + 0.5) / 32) * Math.PI * 2 + rotation) < 0 ===
          (layer === back)
      ) {
        end++
      }
      const upper: Phaser.Math.Vector2[] = []
      const lower: Phaser.Math.Vector2[] = []
      for (let i = first; i <= end; i++) {
        const p = point(i)
        upper.push(new Phaser.Math.Vector2(p.x, p.y - p.width))
        lower.push(new Phaser.Math.Vector2(p.x, p.y + p.width))
      }
      layer.fillStyle(0x43c5ec, fade * 0.56)
      layer.fillPoints([...upper, ...lower.reverse()], true)
      first = end
    }
    for (let i = 0; i < 32; i += 2) {
      const angle = (i / 32) * Math.PI * 2 + rotation
      const layer = Math.sin(angle) < 0 ? back : front
      const p = point(i)
      const shimmer = 0.55 + 0.45 * Math.sin(time * 0.009 + i * 1.7) ** 2
      layer.fillStyle(i % 4 ? 0xb1f4ff : 0xffffff, fade * shimmer * 0.9)
      layer.fillEllipse(
        p.x,
        p.y + Math.sin(i * 2.4 + ring) * p.width * 0.45,
        (3.4 + (i % 3)) * scale,
        (1.4 + (i % 4) * 0.35) * scale
      )
      if (i % 8 === 0) {
        layer.fillStyle(
          0xffffff,
          fade * (0.5 + 0.4 * Math.sin(time * 0.012 + i) ** 2)
        )
        layer.fillCircle(p.x, p.y - p.width * 0.5, 1.1 * scale)
      }
    }
  }
  for (let i = 0; i < 14; i++) {
    const phase = (time * (0.00055 + (i % 3) * 0.00012) + i * 0.137) % 1
    const angle = i * 2.4 + rotation * 0.45
    const layer = Math.sin(angle) < 0 ? back : front
    const x = Math.cos(angle) * (29 + phase * (9 + (i % 4))) * scale
    const y = (-5 - phase * (61 + (i % 4) * 5) + Math.sin(angle) * 5) * scale
    const alpha = fade * Math.sin(phase * Math.PI)
    const radius = (1.3 + (i % 3) * 0.55) * scale
    layer.fillStyle(0x68dff3, alpha * 0.45)
    layer.fillEllipse(x, y, radius * 2, radius * 2.8)
    layer.fillStyle(0xe4ffff, alpha * 0.85)
    layer.fillEllipse(
      x - radius * 0.25,
      y - radius * 0.5,
      radius * 0.65,
      radius
    )
  }
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.4 + rotation
    const rise = (time * 0.035 + i * 9) % 70
    const layer = Math.sin(angle) < 0 ? back : front
    const x = Math.cos(angle) * (26 + (i % 3) * 4) * scale
    const y = (-rise + Math.sin(angle) * 5) * scale
    const alpha = fade * Math.sin((rise / 70) * Math.PI)
    if (i % 3 === 0) {
      drawFourPointStar(layer, x, y, 3 * scale, 0xe9ffff, alpha)
    } else {
      layer.fillStyle(0xc5faff, alpha * 0.85)
      layer.fillCircle(x, y, (1.3 + (i % 2) * 0.5) * scale)
    }
  }
}

export const aquaRingAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  flip,
  delay = 0,
  data,
  pokemonsOnBoard
}) => {
  const [x, y] = transformEntityCoordinates(positionX, positionY, flip)
  const destination = isBoardCellObject(data?.destination)
    ? data.destination
    : undefined
  const caster =
    typeof data?.casterId === "string"
      ? pokemonsOnBoard.find((pokemon) => pokemon.id === data.casterId)
      : pokemonsOnBoard.find(
          (pokemon) =>
            pokemon.positionX === positionX && pokemon.positionY === positionY
        )

  const createWater = (
    initialX: number,
    initialY: number,
    scale: number,
    start: number,
    followCaster: boolean
  ) => {
    const back = scene.add
      .graphics({ x: initialX, y: initialY })
      .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
    const front = scene.add
      .graphics({ x: initialX, y: initialY })
      .setDepth(DEPTH.PROJECTILE)
    const halo = followCaster
      ? scene.add
          .graphics({ x: initialX, y: initialY + 5 })
          .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
      : undefined
    if (halo && caster) {
      caster.addAt(halo, caster.getIndex(caster.sprite))
      // Shadow frame trimming can shift its center between animation frames.
      const center = caster.shadow?.active
        ? getShadowLocalCenter(caster.shadow)
        : { x: 0, y: 5 }
      halo.setPosition(center.x, center.y)
    }
    scene.abilitiesVfxGroup?.add(back)
    const follow = () => {
      if (caster?.active) {
        back.setPosition(caster.x, caster.y)
        front.setPosition(caster.x, caster.y)
      }
    }
    if (followCaster && caster) {
      scene.events.on(Phaser.Scenes.Events.POST_UPDATE, follow)
    }
    const tween = scene.tweens.addCounter({
      from: 0,
      to: DURATION,
      duration: DURATION,
      delay: Math.max(0, delay) + start,
      onUpdate: (counter) => {
        if (!back.active || !front.active) return
        back.clear()
        front.clear()
        const time = counter.getValue() ?? 0
        if (halo?.active) {
          const opacity =
            Phaser.Math.Clamp(time / 180, 0, 1) *
            Phaser.Math.Clamp((DURATION - time) / 400, 0, 1)
          halo.clear()
          halo.fillStyle(0x38bde2, opacity * 0.2)
          halo.fillEllipse(0, 0, 92, 33)
          halo.lineStyle(3, 0x8beeff, opacity * 0.72)
          halo.strokeEllipse(0, 0, 92, 33)
          halo.lineStyle(1.5, 0xd8ffff, opacity * 0.62)
          halo.strokeEllipse(0, 0, 68, 23)
          const wave = (time % 720) / 720
          halo.lineStyle(
            1.5,
            0xe9ffff,
            opacity * 0.8 * Math.sin(Math.PI * wave)
          )
          halo.strokeEllipse(0, 0, 18 + wave * 64, 6 + wave * 23)
        }
        drawWater(back, front, time, scale)
      },
      onComplete: () => back.destroy()
    })
    back.once(Phaser.GameObjects.Events.DESTROY, () => {
      tween.stop()
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, follow)
      front.destroy()
      if (halo?.active) halo.destroy()
    })
  }

  createWater(x, y, 1, 0, true)
  for (const ally of getSurgeAllies(
    data,
    destination?.x ?? positionX,
    destination?.y ?? positionY
  )) {
    const [allyX, allyY] = transformEntityCoordinates(ally.x, ally.y, flip)
    createWater(allyX, allyY, 0.7, 150, false)
  }
}
