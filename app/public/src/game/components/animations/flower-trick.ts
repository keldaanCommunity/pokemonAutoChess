import Phaser, { type GameObjects } from "phaser"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawFlowerPetal,
  drawFourPointStar,
  drawSmokeCloud,
  isBoardCell,
  onSprite
} from "./helpers"

const FLIGHT = 320
export const FLOWER_TRICK_EXPLOSION_DURATION = 650
const { Clamp, Linear } = Phaser.Math
const CRACKLE_POINTS = [
  [-4, -3],
  [-1, 0],
  [-3, 3],
  [1, 1],
  [4, 4]
] as const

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
  graphics.lineStyle(2, 0x100b12).strokeEllipse(0, 3, 21, 24)
  graphics
    .lineStyle(1.5, 0x100b12)
    .strokeTriangle(-8, -4, -2, 10, 0, -6)
    .strokeTriangle(1, -6, 4, 9, 8, -4)
  graphics
    .lineStyle(1.5, 0x100b12)
    .strokeEllipse(-6, -9, 9, 8)
    .strokeEllipse(0, -12, 9, 9)
    .strokeEllipse(6, -9, 9, 8)
}

function drawCrackle(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  rotation: number,
  scale: number,
  alpha: number
) {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const drawStroke = (width: number, color: number, opacity: number) => {
    graphics.lineStyle(width, color, opacity).beginPath()
    CRACKLE_POINTS.forEach(([px, py], index) => {
      const pointX = x + (px * cos - py * sin) * scale
      const pointY = y + (px * sin + py * cos) * scale
      if (index === 0) graphics.moveTo(pointX, pointY)
      else graphics.lineTo(pointX, pointY)
    })
    graphics.strokePath()
  }
  drawStroke(2.4, 0xffa52c, alpha * 0.85)
  drawStroke(1, 0xfff5bb, alpha)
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
    const crackles = scene.add.graphics()
    const bud = scene.add.graphics().setAlpha(0)
    drawFlowerBud(bud)
    effect.add([glints, bud, crackles, launch])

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
        const fuseProgress = Clamp((time - FLIGHT) / (duration - FLIGHT), 0, 1)
        const orbitProgress = Clamp((time - FLIGHT) / 180, 0, 1)
        const orbitAngle = ((time - FLIGHT) / 1300) * Math.PI * 2 - Math.PI / 2
        const x =
          Linear(startX, endX, travel) +
          Math.cos(orbitAngle) * 22 * orbitProgress
        const y =
          Linear(startY - 20, endY, travel) -
          Math.sin(travel * Math.PI) * 24 +
          Math.sin(orbitAngle) * 13 * orbitProgress
        bud
          .setPosition(x, y)
          .setScale(travel < 1 ? 1.08 : 0.96 + Math.sin(time / 300) * 0.048)
          .setRotation(
            travel < 1
              ? Math.sin(travel * Math.PI) * 0.35
              : Math.sin(orbitAngle) * 0.25
          )
          .setAlpha(
            Clamp(time / 60, 0, 1) * Clamp((duration - time) / 100, 0, 1)
          )

        glints.clear()
        crackles.clear()
        const launchProgress = Clamp(time / 200, 0, 1)
        launch
          .setScale(0.8 + launchProgress * 0.2)
          .setAlpha(Clamp((200 - time) / 90, 0, 1))
        if (time >= FLIGHT) {
          const pulse = 0.35 + (0.35 * (1 + Math.sin(time / 260))) / 2
          drawFourPointStar(glints, x + 17, y - 10, 4, 0xe9ffad, pulse)
          drawFourPointStar(glints, x - 15, y + 6, 3, 0xffc7e4, pulse)
          const cracklePeriod = Linear(480, 240, fuseProgress)
          const fuseElapsed = time - FLIGHT
          for (let i = 0; i < 3; i++) {
            const phase =
              (fuseElapsed + (i * cracklePeriod) / 3) % cracklePeriod
            const alpha = 1 - Clamp(phase / 75, 0, 1)
            if (alpha <= 0) continue
            const angle = orbitAngle + (i * Math.PI * 2) / 3
            drawCrackle(
              crackles,
              x + Math.cos(angle) * 12,
              y + Math.sin(angle) * 8,
              angle + Math.PI / 2,
              0.75 + alpha * 0.25,
              alpha
            )
          }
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
    .setScale(3)
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(effect)

  const smoke = [
    { x: -1, y: -1, delay: 32, scale: 0.95, bend: 3, phase: 0.3 },
    { x: 0, y: -1, delay: 14, scale: 1.04, bend: -2, phase: 1.8 },
    { x: 1, y: -1, delay: 45, scale: 0.88, bend: 4, phase: 3.1 },
    { x: -1, y: 0, delay: 21, scale: 1.08, bend: -4, phase: 4.7 },
    { x: 1, y: 0, delay: 0, scale: 0.92, bend: 2, phase: 2.4 },
    { x: -1, y: 1, delay: 5, scale: 1.02, bend: 4, phase: 5.2 },
    { x: 0, y: 1, delay: 18, scale: 1.12, bend: -3, phase: 0.9 },
    { x: 1, y: 1, delay: 38, scale: 0.96, bend: -4, phase: 3.8 }
  ].flatMap((puff) => {
    const cellX = positionX + puff.x
    const cellY = positionY + puff.y
    if (!isBoardCell(cellX, cellY)) return []
    const [cellCenterX, cellCenterY] = transformEntityCoordinates(
      cellX,
      cellY,
      flip
    )
    const dx = (cellCenterX - x) / 3
    const dy = (cellCenterY - y + 18) / 3
    const distance = Math.hypot(dx, dy)
    return [
      {
        color: (puff.x + puff.y) % 2 === 0 ? 0xa2d987 : 0x7ab46b,
        dx,
        dy,
        bendX: (-dy / distance) * puff.bend,
        bendY: (dx / distance) * puff.bend,
        delay: puff.delay,
        scale: puff.scale,
        phase: puff.phase
      }
    ]
  })
  const smokeLayer = scene.add.graphics()
  effect.add(smokeLayer)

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

  const petals = Array.from({ length: 12 }, (_, i) => {
    const petal = scene.add.graphics().setAlpha(0)
    drawFlowerPetal(petal, i % 2 ? 0xff91c7 : 0xffd0e3)
    effect.add(petal)
    const angle = (i * Math.PI * 2) / 12 + 0.18 + Math.sin(i * 1.9) * 0.05
    const distance = 31 + (i % 3) * 7 + Math.sin(i * 2.4) * 1.5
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
      smokeLayer.clear()
      for (const puff of smoke) {
        const puffTime = time - puff.delay
        if (puffTime < 0) continue
        const puffProgress = Clamp(
          puffTime / (FLOWER_TRICK_EXPLOSION_DURATION - puff.delay),
          0,
          1
        )
        const puffSpread = 1 - (1 - puffProgress) ** 2
        const curve = Math.sin(Math.PI * puffProgress)
        drawSmokeCloud(
          smokeLayer,
          puff.dx * puffSpread + puff.bendX * curve,
          puff.dy * puffSpread + puff.bendY * curve,
          13 * (0.5 + puffSpread * 0.7) * puff.scale,
          11.5 * (0.5 + puffSpread * 0.7) * puff.scale,
          puff.color,
          Math.sin(Math.PI * puffProgress) * 0.8 * 0.42,
          puff.phase + puffTime * 0.008
        )
      }
      for (const [i, { petal, dx, dy }] of petals.entries()) {
        petal
          .setPosition(dx * spread, dy * spread + progress * progress * 12)
          .setRotation(i * 0.8 + progress * (i % 2 ? 3 : -3))
          .setScale(0.78 + (i % 4) * 0.06)
          .setAlpha(1 - Clamp((progress - 0.55) / 0.45, 0, 1))
      }
    },
    onComplete: () => effect.destroy()
  })
  effect.once(Phaser.GameObjects.Events.DESTROY, () => tween.stop())
}
