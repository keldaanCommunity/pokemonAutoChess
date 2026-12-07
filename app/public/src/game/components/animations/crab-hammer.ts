import Phaser from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addAbilitySprite,
  GROUND_EFFECT_HEIGHT_RATIO,
  getShadowLocalCenter,
  getShadowWorldCenter,
  isBoardCell
} from "./helpers"

const ORB_TRAVEL_DURATION = 70
const ORB_SOURCE_OFFSET = CELL_WIDTH * 0.12
const ORB_FADE_DURATION = 70
const IMPACT_DURATION = 260
const CASTER_AURA_DURATION = ORB_TRAVEL_DURATION + IMPACT_DURATION
const CASTER_AURA_FADE_IN = 50
const CASTER_AURA_FADE_OUT = 90
const IMPACT_START_DELAY = ORB_TRAVEL_DURATION
const IMPACT_REVEAL_DURATION = 60
const CRABHAMMER_FRAME_COUNT = 17
const IMPACT_START_FRAME = 8
const IMPACT_FRAME_RATE =
  ((CRABHAMMER_FRAME_COUNT - IMPACT_START_FRAME) * 1000) / IMPACT_DURATION

function getWaterOrbContour(radiusX: number, radiusY: number) {
  const segments = 24
  return Array.from({ length: segments }, (_, index) => {
    const angle = -Math.PI / 2 + (index / segments) * Math.PI * 2
    const irregularity =
      1 + Math.sin(angle * 3 + 0.7) * 0.085 + Math.sin(angle * 5 - 1.1) * 0.045
    return new Phaser.Math.Vector2(
      Math.cos(angle) * radiusX * irregularity,
      Math.sin(angle) * radiusY * irregularity
    )
  })
}

function drawWaterOrb(graphics: Phaser.GameObjects.Graphics, scale: number) {
  const radius = 20 * scale
  const contour = getWaterOrbContour(radius, radius * 0.82)
  graphics.fillStyle(0x48c0f8, 0.9)
  graphics.fillPoints(contour, true)
  graphics.lineStyle(2.2 * scale, 0xb0f8f8, 0.94)
  graphics.strokePoints(contour, true)

  graphics.fillStyle(0x80e0f8, 0.94)
  graphics.fillPoints(
    getWaterOrbContour(radius * 0.78, radius * 0.64).map(
      (point) =>
        new Phaser.Math.Vector2(
          point.x - radius * 0.04,
          point.y + radius * 0.02
        )
    ),
    true
  )

  graphics.fillStyle(0xf8f8f8, 0.92)
  graphics.fillEllipse(
    -radius * 0.28,
    -radius * 0.32,
    radius * 0.34,
    radius * 0.18
  )
}

export const crabHammerAnimation: AbilityAnimation = (
  args: AbilityAnimationArgs
) => {
  const {
    scene,
    positionX,
    positionY,
    targetX,
    targetY,
    flip,
    ap,
    delay = 0
  } = args
  if (
    !isBoardCell(positionX, positionY) ||
    !isBoardCell(targetX, targetY) ||
    (positionX === targetX && positionY === targetY)
  ) {
    return
  }

  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetScreenX, targetScreenY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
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
  const targetShadowCenter = targetSprite?.shadow?.active
    ? getShadowWorldCenter(targetSprite.shadow)
    : undefined
  const endX = targetShadowCenter?.x ?? targetScreenX
  const endY = targetShadowCenter?.y ?? targetScreenY
  const beamStart = casterSprite?.active
    ? casterSprite.getWorldTransformMatrix().transformPoint(0, -22)
    : { x: casterX, y: casterY - 22 }
  const beamEnd = targetSprite?.active
    ? targetSprite.getWorldTransformMatrix().transformPoint(0, -18)
    : { x: targetScreenX, y: targetScreenY - 18 }
  const deltaX = beamEnd.x - beamStart.x
  const deltaY = beamEnd.y - beamStart.y
  const distance = Math.hypot(deltaX, deltaY)
  if (distance === 0) return

  const scale = 1 + ap / 200
  const castDelay = Math.max(0, delay)
  const directionX = deltaX / distance
  const directionY = deltaY / distance

  const casterHalo = scene.add
    .graphics()
    .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
    .setAlpha(0)
    .setScale(0.82)
  if (casterSprite?.active) {
    const shadowCenter = casterSprite.shadow?.active
      ? getShadowLocalCenter(casterSprite.shadow)
      : { x: 0, y: 5 }
    casterHalo.setPosition(shadowCenter.x, shadowCenter.y)
    casterSprite.addAt(casterHalo, casterSprite.getIndex(casterSprite.sprite))
  } else {
    casterHalo.setPosition(casterX, casterY + 5)
  }
  const auraWidth = CELL_WIDTH * 0.9
  casterHalo.fillStyle(0x48c0f8, 0.2)
  casterHalo.fillEllipse(
    0,
    0,
    auraWidth,
    auraWidth * GROUND_EFFECT_HEIGHT_RATIO
  )
  casterHalo.lineStyle(2, 0x80e0f8, 0.82)
  casterHalo.strokeEllipse(
    0,
    0,
    auraWidth * 0.88,
    auraWidth * 0.88 * GROUND_EFFECT_HEIGHT_RATIO
  )
  casterHalo.lineStyle(1.2, 0xb0f8f8, 0.72)
  casterHalo.strokeEllipse(
    0,
    0,
    auraWidth * 0.58,
    auraWidth * 0.58 * GROUND_EFFECT_HEIGHT_RATIO
  )
  scene.abilitiesVfxGroup?.add(casterHalo)
  const casterHaloTween = scene.tweens.chain({
    targets: casterHalo,
    delay: castDelay,
    tweens: [
      {
        alpha: 1,
        scaleX: 1,
        scaleY: 1,
        duration: CASTER_AURA_FADE_IN,
        ease: Phaser.Math.Easing.Quadratic.Out
      },
      {
        alpha: 1,
        duration:
          CASTER_AURA_DURATION - CASTER_AURA_FADE_IN - CASTER_AURA_FADE_OUT
      },
      {
        alpha: 0,
        scaleX: 0.9,
        scaleY: 0.9,
        duration: CASTER_AURA_FADE_OUT,
        ease: Phaser.Math.Easing.Quadratic.Out
      }
    ],
    onComplete: () => casterHalo.destroy()
  })
  casterHalo.once(Phaser.GameObjects.Events.DESTROY, () =>
    casterHaloTween.stop()
  )

  const sourceOffset = Math.min(ORB_SOURCE_OFFSET, distance * 0.2)
  const orbStartX = beamStart.x + directionX * sourceOffset
  const orbStartY = beamStart.y + directionY * sourceOffset
  const orb = scene.add
    .container(orbStartX, orbStartY)
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
    .setRotation(Math.atan2(deltaY, deltaX))
    .setScale(0.72)
    .setAlpha(0)
  const orbGraphics = scene.add.graphics()
  orb.add(orbGraphics)
  drawWaterOrb(orbGraphics, scale)
  scene.abilitiesVfxGroup?.add(orb)

  const orbTween = scene.tweens.chain({
    targets: orb,
    delay: castDelay,
    tweens: [
      {
        x: beamEnd.x,
        y: beamEnd.y,
        scale: 1.06,
        alpha: 1,
        rotation: Math.atan2(deltaY, deltaX) + 0.45,
        duration: ORB_TRAVEL_DURATION,
        ease: Phaser.Math.Easing.Quadratic.Out
      },
      {
        alpha: 0,
        scale: 0.78,
        duration: ORB_FADE_DURATION,
        ease: Phaser.Math.Easing.Quadratic.Out
      }
    ],
    onComplete: () => orb.destroy()
  })
  orb.once(Phaser.GameObjects.Events.DESTROY, () => orbTween.stop())

  const impactSprite = addAbilitySprite(scene, "CRABHAMMER", ap, [endX, endY], {
    frame: "CRABHAMMER/008.png",
    origin: [0.5, 1],
    scale: (CELL_WIDTH * 0.85) / 64,
    depth: DEPTH.HIT_FX_ABOVE_POKEMON,
    alpha: 0,
    animOptions: {
      frameRate: IMPACT_FRAME_RATE,
      delay: castDelay + IMPACT_START_DELAY,
      startFrame: IMPACT_START_FRAME,
      showBeforeDelay: false,
      showOnStart: true
    }
  })
  if (impactSprite) {
    const revealTween = scene.tweens.add({
      targets: impactSprite,
      alpha: 1,
      duration: IMPACT_REVEAL_DURATION,
      delay: castDelay + IMPACT_START_DELAY - IMPACT_REVEAL_DURATION,
      ease: Phaser.Math.Easing.Quadratic.Out
    })
    impactSprite.once(Phaser.GameObjects.Events.DESTROY, () =>
      revealTween.stop()
    )
  }
}
