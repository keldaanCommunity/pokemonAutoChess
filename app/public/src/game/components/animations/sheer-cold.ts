import Phaser from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { logger } from "../../../../../utils/logger"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addAbilitySprite,
  drawFourPointStar,
  drawGlaciateCasterWind,
  drawIceShard,
  drawSnowflake,
  getGlaciateCrystalFrames,
  isBoardCell
} from "./helpers"

const TRAVEL_DURATION = 320
const DURATION = 1000
const FADE_DURATION = 180
const ORBIT_SCALE = 0.38
const ICE = 0x9deaff
const PALE_ICE = 0xd9fbff
const { Clamp } = Phaser.Math

export const sheerColdAnimation: AbilityAnimation = (args) => {
  const { scene, positionX, positionY, targetX, targetY, flip } = args
  if (!isBoardCell(positionX, positionY)) return

  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const targetCell = isBoardCell(targetX, targetY)
    ? transformEntityCoordinates(targetX, targetY, flip)
    : null
  const caster = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.positionX === positionX && pokemon.positionY === positionY
  )
  const target = targetCell
    ? args.pokemonsOnBoard.find(
        (pokemon) =>
          pokemon.positionX === targetX && pokemon.positionY === targetY
      )
    : undefined
  const back = scene.add.graphics().setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const front = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const travel = scene.add.graphics().setDepth(DEPTH.PROJECTILE)
  const impact = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(back)
  const lance = targetCell
    ? addAbilitySprite(
        scene,
        Ability.GLACIAL_LANCE,
        args.ap,
        [casterX, casterY],
        {
          origin: [0.5, 0.5],
          scale: 1.4,
          depth: DEPTH.PROJECTILE,
          apScaling: false,
          destroyOnComplete: false
        }
      )
    : null
  if (lance) {
    scene.abilitiesVfxGroup?.remove(lance)
    lance.anims.stop()
    lance.setAlpha(0)
  }
  const crystalFrames = targetCell ? getGlaciateCrystalFrames(scene) : []
  if (targetCell && crystalFrames.length === 0) {
    logger.warn("Missing GLACIATE crystal frames in abilities texture")
  }
  const crystals = Array.from(
    { length: crystalFrames.length > 0 ? 14 : 0 },
    (_, index) =>
      scene.add
        .image(
          casterX,
          casterY,
          "abilities",
          crystalFrames[(index * 7) % crystalFrames.length]
        )
        .setOrigin(0.5)
        .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
        .setScale(1.3 + (index % 3) * 0.25)
        .setAlpha(0)
  )
  const glints = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)

  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, args.delay ?? 0),
    onUpdate: (counter) => {
      if (!back.active) return
      const time = counter.getValue() ?? 0
      const start = caster?.active
        ? caster.getWorldTransformMatrix().transformPoint(0, -22)
        : { x: casterX, y: casterY - 22 }
      const end = target?.active
        ? target.getWorldTransformMatrix().transformPoint(0, -18)
        : targetCell
          ? { x: targetCell[0], y: targetCell[1] - 18 }
          : null

      back.clear()
      front.clear()
      travel.clear()
      impact.clear()
      glints.clear()
      drawGlaciateCasterWind(
        back,
        start.x,
        start.y,
        time,
        false,
        DURATION,
        FADE_DURATION,
        ORBIT_SCALE
      )
      drawGlaciateCasterWind(
        front,
        start.x,
        start.y,
        time,
        true,
        DURATION,
        FADE_DURATION,
        ORBIT_SCALE
      )
      if (!end) return

      const progress = Clamp(time / TRAVEL_DURATION, 0, 1)
      const dx = end.x - start.x
      const dy = end.y - start.y
      const angle = Math.atan2(dy, dx)
      if (lance) {
        lance.setPosition(start.x + dx * progress, start.y + dy * progress)
        lance.setRotation(angle + Math.PI / 2)
        lance.setFrame(
          `GLACIAL_LANCE/00${Math.min(5, Math.floor(progress * 6))}.png`
        )
        lance.setAlpha(time < TRAVEL_DURATION ? Clamp(time / 40, 0, 1) : 0)
      }

      if (time < TRAVEL_DURATION) {
        for (let index = 0; index < 6; index++) {
          const trailProgress = Math.max(0, progress - index * 0.08)
          const offset = Math.sin(time * 0.015 + index * 2) * (5 + index * 2)
          drawSnowflake(
            travel,
            start.x + dx * trailProgress - Math.sin(angle) * offset,
            start.y + dy * trailProgress + Math.cos(angle) * offset,
            2.5 + (index % 2),
            Clamp(time / 50, 0, 1) * (0.8 - index * 0.08),
            PALE_ICE
          )
        }
      } else {
        const hit = Clamp((time - TRAVEL_DURATION) / 580, 0, 1)
        const spread = Phaser.Math.Easing.Quadratic.Out(hit)
        const alpha = Clamp((time - TRAVEL_DURATION) / 35, 0, 1) * (1 - hit)
        crystals.forEach((crystal, index) => {
          const direction = (index / crystals.length) * Math.PI * 2 + 0.3
          const distance = spread * (36 + (index % 4) * 10)
          crystal
            .setPosition(
              end.x + Math.cos(direction) * distance,
              end.y + Math.sin(direction) * distance
            )
            .setRotation(direction + time * (index % 2 === 0 ? 0.003 : -0.003))
            .setAlpha(alpha * 0.9)
        })
        for (let index = 0; index < 5; index++) {
          const age = time - TRAVEL_DURATION - index * 35
          const glint = Clamp(age / 30, 0, 1) * Clamp((260 - age) / 160, 0, 1)
          if (glint <= 0) continue
          const direction = index * 2.4
          const distance = index === 0 ? 0 : 18 + index * 5
          const x = end.x + Math.cos(direction) * distance
          const y = end.y + Math.sin(direction) * distance
          const size = index === 0 ? 30 : 12 + (index % 2) * 4
          drawFourPointStar(glints, x, y, size, ICE, glint * 0.55)
          drawFourPointStar(glints, x, y, size * 0.55, 0xffffff, glint)
        }
        for (let index = 0; index < 12; index++) {
          const direction =
            (index / 12) * Math.PI * 2 + 0.18 + Math.sin(index * 2.3) * 0.1
          const distance = spread * (32 + (index % 3) * 12)
          const x = end.x + Math.cos(direction) * distance
          const y = end.y + Math.sin(direction) * distance
          drawIceShard(
            impact,
            x,
            y,
            direction + Math.PI / 2,
            8 + (index % 3) * 3,
            3,
            alpha,
            PALE_ICE,
            ICE
          )
          drawSnowflake(
            impact,
            x + Math.cos(direction) * 8,
            y + Math.sin(direction) * 8,
            3,
            alpha * 0.9,
            PALE_ICE
          )
        }
      }
    },
    onComplete: () => back.destroy()
  })
  back.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    front.destroy()
    travel.destroy()
    impact.destroy()
    lance?.destroy()
    crystals.forEach((crystal) => crystal.destroy())
    glints.destroy()
  })
}
