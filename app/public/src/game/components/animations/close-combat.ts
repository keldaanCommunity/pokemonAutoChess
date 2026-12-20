import Phaser from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addProceduralEffect,
  clamp01,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getShadowLocalCenter,
  isBoardCell
} from "./helpers"

const DURATION = 920
const TRAVEL = 150
const IMPACT_DURATION = 150
const SLASH_SCALE = 1.05
const IMPACT_SCALE = 1.4

function drawSlash(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  curvature: number,
  width: number,
  color: number,
  alpha: number,
  jagged = false,
  start = 0,
  end = 1,
  separation = 0
) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const points: Phaser.Math.Vector2[] = []
  const edge = [0.6, 1, 0.8, 1.15, 0.65, 1, 0.8, 1.2, 0.65, 1, 0.8, 1, 0.6]
  for (const side of [-1, 1]) {
    for (let step = 0; step <= 12; step++) {
      const pointIndex = side === -1 ? step : 12 - step
      const progress = pointIndex / 12
      const t = start + (end - start) * progress
      const along = (t - 0.5) * 78
      const taper = Math.sin(Math.PI * progress)
      const across = curvature * Math.sin(Math.PI * t) + separation * taper
      const irregularity = jagged && side === -1 ? edge[pointIndex] : 1
      const thickness = side * width * taper * irregularity
      points.push(
        new Phaser.Math.Vector2(
          x + (along * cos - (across + thickness) * sin) * SLASH_SCALE,
          y + (along * sin + (across + thickness) * cos) * SLASH_SCALE
        )
      )
    }
  }
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(points, true)
}

export const closeCombatAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  pokemonsOnBoard,
  targetX,
  targetY,
  flip,
  delay = 0
}) => {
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

  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  // The ground layer lives in the caster's container, under its image; the
  // caster's destruction ends the whole effect through it.
  const [ground, behind, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    onUpdate: (time) => {
      ground.clear()

      const halo =
        clamp01(time / 70) * clamp01((lastSlashEnd + 150 - time) / 150)
      if (halo > 0) {
        const shadow = casterSprite?.shadow
        if (shadow) {
          const center = getShadowLocalCenter(shadow)
          ground.setPosition(center.x, center.y)
        }
        const growth = Math.min(time, 140)
        const width = 64 + growth * 0.1
        const height = width * GROUND_EFFECT_HEIGHT_RATIO
        ground.fillStyle(0xff3b24, halo * 0.35)
        ground.fillEllipse(0, 0, width, height)
        ground.lineStyle(5, 0xff3b24, halo * 0.75)
        ground.strokeEllipse(0, 0, width, height)
        ground.lineStyle(3, 0xff6339, halo)
        ground.strokeEllipse(
          0,
          0,
          width - 5,
          (width - 5) * GROUND_EFFECT_HEIGHT_RATIO
        )
        ground.lineStyle(2, 0xfff4db, halo)
        ground.strokeEllipse(
          0,
          0,
          width - 12,
          (width - 12) * GROUND_EFFECT_HEIGHT_RATIO
        )
      }

      strikeStarts.forEach((start, index) => {
        const elapsed = time - start
        if (elapsed < 0 || elapsed >= TRAVEL + IMPACT_DURATION) return

        const angle = strikeAngles[index] ?? casterAngle
        const offset = strikeOffsets[index] ?? 0
        const hitX = targetScreenX + normalX * offset
        const hitY = targetScreenY - 8 + normalY * offset

        if (elapsed < TRAVEL) {
          const progress = elapsed / TRAVEL
          const x = Phaser.Math.Linear(casterX, hitX, progress)
          const y = Phaser.Math.Linear(casterY - 8, hitY, progress)
          const alpha = clamp01(elapsed / 25)
          const curve = index % 2 === 0 ? 13 : -13
          drawSlash(behind, x, y, angle, curve, 17, 0xff3b24, alpha * 0.26)
          drawSlash(front, x, y, angle, curve, 10, 0xff6339, alpha * 0.85)
          drawSlash(front, x, y, angle, curve, 6, 0xfff4db, alpha, true)
          drawSlash(
            front,
            x,
            y,
            angle,
            curve,
            1.8,
            0xfff8e9,
            alpha * 0.9,
            true,
            0.12,
            0.84,
            curve > 0 ? -12 : 12
          )
        } else {
          const impactTime = elapsed - TRAVEL
          const flash = clamp01(1 - impactTime / IMPACT_DURATION)
          const expansion = impactTime * 0.1 * IMPACT_SCALE
          behind.fillStyle(0xffa52f, flash * 0.2)
          behind.fillCircle(hitX, hitY, 12 * IMPACT_SCALE + expansion)

          for (let i = 0; i < 8; i++) {
            const rayAngle = angle + (i * Math.PI * 2) / 8 + Math.PI * 0.03
            const dx = Math.cos(rayAngle)
            const dy = Math.sin(rayAngle)
            const inner = 4 * IMPACT_SCALE + expansion * 0.3
            const outer = (i % 2 === 0 ? 25 : 16) * IMPACT_SCALE + expansion
            const width = (i % 2 === 0 ? 4 : 2.5) * IMPACT_SCALE
            front.fillStyle(i % 3 === 0 ? 0xfff7c7 : 0xffbf37, flash)
            front.fillTriangle(
              hitX + dx * inner - dy * width,
              hitY + dy * inner + dx * width,
              hitX + dx * outer,
              hitY + dy * outer,
              hitX + dx * inner + dy * width,
              hitY + dy * inner - dx * width
            )
          }
          front.fillStyle(0xfff8ce, flash)
          front.fillCircle(hitX, hitY, 5 * IMPACT_SCALE + expansion * 0.2)
        }
      })

      const fade = clamp01((DURATION - time) / 170)
      ground.setAlpha(fade)
      behind.setAlpha(fade)
      front.setAlpha(fade)
    }
  })
  if (casterSprite) {
    ground.setPosition(0, 5)
    casterSprite.addAt(ground, casterSprite.getIndex(casterSprite.sprite))
  } else {
    ground.setPosition(casterX, casterY + 5)
  }

  const casterAngle = Math.atan2(
    targetScreenY - casterY,
    targetScreenX - casterX
  )
  const strikeAngles = [
    casterAngle - 1.15,
    casterAngle + 0.95,
    casterAngle - 0.48,
    casterAngle + 1.42,
    casterAngle + 0.28
  ]
  const strikeOffsets = [-9, 8, -3, 10, 0]
  const strikeStarts = [0, 115, 230, 345, 460]
  const lastSlashEnd = strikeStarts[strikeStarts.length - 1] + TRAVEL
  const directionX = Math.cos(casterAngle)
  const directionY = Math.sin(casterAngle)
  const normalX = -directionY
  const normalY = directionX
}
