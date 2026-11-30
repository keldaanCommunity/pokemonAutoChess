import Phaser, { type GameObjects } from "phaser"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import { drawFourPointStar, isBoardCell, onSprite } from "./helpers"

const FLIGHT = 320
export const FLOWER_TRICK_EXPLOSION_DURATION = 650
const { Clamp, Linear } = Phaser.Math

function drawFlowerBud(graphics: GameObjects.Graphics) {
  graphics.fillStyle(0x102e1d)
  graphics.fillEllipse(0, 3, 21, 24)
  graphics.fillStyle(0x28633a)
  graphics.fillEllipse(-2, 0, 18, 19)
  graphics.fillStyle(0x69ba50)
  graphics.fillTriangle(-8, -4, -2, 10, 0, -6)
  graphics.fillTriangle(1, -6, 4, 9, 8, -4)
  graphics.fillStyle(0xff7cbb)
  graphics.fillEllipse(-6, -9, 9, 8)
  graphics.fillEllipse(0, -12, 9, 9)
  graphics.fillEllipse(6, -9, 9, 8)
  graphics.fillStyle(0xffbddb)
  graphics.fillEllipse(-2, -13, 5, 3)
}

export const flowerTrickAnimation: AbilityAnimation = onSprite(
  ({
    scene,
    positionX,
    positionY,
    targetX,
    targetY,
    targetSprite,
    flip,
    delay = 0
  }) => {
    if (
      !isBoardCell(positionX, positionY) ||
      !isBoardCell(targetX, targetY) ||
      !targetSprite
    )
      return

    const [startX, startY] = transformEntityCoordinates(
      positionX,
      positionY,
      flip
    )
    const effect = scene.add.container().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
    scene.abilitiesVfxGroup?.add(effect)
    const angle = Math.atan2(targetSprite.y - startY, targetSprite.x - startX)
    const launch = scene.add
      .graphics({
        x: startX + Math.cos(angle) * 18,
        y: startY - 20 + Math.sin(angle) * 10
      })
      .setAlpha(0)
    launch.lineStyle(7, 0xcaffc9, 0.35).strokeCircle(0, 0, 35)
    launch.lineStyle(3, 0xf3ffdf, 0.95).strokeCircle(0, 0, 35)
    drawFourPointStar(launch, 0, 0, 24, 0xe9ffab, 0.65)
    drawFourPointStar(launch, 0, 0, 18, 0xffffff, 0.95)
    const glints = scene.add.graphics()
    const bud = scene.add.graphics().setAlpha(0)
    drawFlowerBud(bud)
    effect.add([glints, bud, launch])

    const duration = AbilityConfigs[Ability.FLOWER_TRICK].explosionDelay
    const tween = scene.tweens.addCounter({
      from: 0,
      to: duration,
      duration,
      delay,
      onUpdate: (counter) => {
        if (!effect.active) return
        if (!targetSprite.active) {
          effect.destroy()
          return
        }
        const time = counter.getValue() ?? 0
        const travel = Clamp(time / FLIGHT, 0, 1)
        const endX = targetSprite.x
        const endY = targetSprite.y - 35
        const x = Linear(startX, endX, travel)
        const y =
          Linear(startY - 20, endY, travel) -
          Math.sin(travel * Math.PI) * 24 +
          (travel === 1 ? Math.sin(time / 300) * 2 : 0)
        bud
          .setPosition(x, y)
          .setScale(travel < 1 ? 1.08 : 0.96 + Math.sin(time / 300) * 0.048)
          .setRotation(travel < 1 ? Math.sin(travel * Math.PI) * 0.35 : 0)
          .setAlpha(
            Clamp(time / 60, 0, 1) * Clamp((duration - time) / 100, 0, 1)
          )

        glints.clear()
        const launchProgress = Clamp(time / 200, 0, 1)
        launch
          .setScale(0.8 + launchProgress * 0.2)
          .setAlpha(Clamp((200 - time) / 90, 0, 1))
        if (time >= FLIGHT) {
          const pulse = 0.35 + (0.35 * (1 + Math.sin(time / 260))) / 2
          drawFourPointStar(glints, x + 17, y - 10, 4, 0xe9ffad, pulse)
          drawFourPointStar(glints, x - 15, y + 6, 3, 0xffc7e4, pulse)
        }
      },
      onComplete: () => effect.destroy()
    })
    effect.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
  }
)

export const flowerTrickExplosionAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  flip,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return
  const [x, y] = transformEntityCoordinates(positionX, positionY, flip)
  const effect = scene.add
    .container(x, y - 18)
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(effect)

  const smoke = Array.from({ length: 5 }, (_, i) => {
    const cloud = scene.add.graphics().setAlpha(0)
    cloud.fillStyle(i % 2 ? 0x7ab46b : 0xa2d987, 0.42)
    cloud.fillCircle(-5, 2, 9)
    cloud.fillCircle(3, -4, 11)
    cloud.fillCircle(10, 2, 8)
    effect.add(cloud)
    const angle = (i * Math.PI * 2) / 5 + 0.25
    return { cloud, dx: Math.cos(angle) * 30, dy: Math.sin(angle) * 20 }
  })

  const burst = scene.add.graphics().setAlpha(0)
  burst.fillStyle(0xc9f45d, 0.4).fillCircle(0, 0, 26)
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4
    const length = i % 2 ? 38 : 46
    burst.fillStyle(i % 2 ? 0xc6f25e : 0xffec72, 0.9)
    burst.fillTriangle(
      Math.cos(angle - 0.42) * 12,
      Math.sin(angle - 0.42) * 12,
      Math.cos(angle) * length,
      Math.sin(angle) * length,
      Math.cos(angle + 0.42) * 12,
      Math.sin(angle + 0.42) * 12
    )
  }
  burst.fillStyle(0xfff8b6, 0.95).fillCircle(0, 0, 15)
  effect.add(burst)

  const petals = Array.from({ length: 8 }, (_, i) => {
    const petal = scene.add.graphics().setAlpha(0)
    petal.fillStyle(i % 2 ? 0xff91c7 : 0xffd0e3)
    petal.fillEllipse(0, 0, 7, 13)
    petal.fillStyle(0xffeff2, 0.65).fillEllipse(-1, -2, 2, 6)
    effect.add(petal)
    const angle = (i * Math.PI * 2) / 8 + 0.18
    const distance = 31 + (i % 3) * 7
    return {
      petal,
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance * 0.75
    }
  })

  const tween = scene.tweens.addCounter({
    from: 0,
    to: FLOWER_TRICK_EXPLOSION_DURATION,
    duration: FLOWER_TRICK_EXPLOSION_DURATION,
    delay,
    onUpdate: (counter) => {
      if (!effect.active) return
      const time = counter.getValue() ?? 0
      const flash = Clamp(time / 230, 0, 1)
      burst.setScale(0.55 + flash * 0.6).setAlpha((1 - flash) ** 1.5)
      const progress = Clamp(time / FLOWER_TRICK_EXPLOSION_DURATION, 0, 1)
      const spread = 1 - (1 - progress) ** 2
      for (const { cloud, dx, dy } of smoke) {
        cloud
          .setPosition(dx * spread, dy * spread - progress * 10)
          .setScale(0.5 + spread * 0.7)
          .setAlpha(Math.sin(Math.PI * progress) * 0.8)
      }
      for (const [i, { petal, dx, dy }] of petals.entries()) {
        petal
          .setPosition(dx * spread, dy * spread + progress * progress * 12)
          .setRotation(i * 0.8 + progress * (i % 2 ? 3 : -3))
          .setScale(0.75 + (i % 3) * 0.1)
          .setAlpha(1 - Clamp((progress - 0.55) / 0.45, 0, 1))
      }
    },
    onComplete: () => effect.destroy()
  })
  effect.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}
