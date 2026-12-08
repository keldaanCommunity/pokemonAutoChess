import Phaser from "phaser"
import { BOARD_HEIGHT, BOARD_WIDTH, CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getQuadraticBezierPoint,
  getShadowWorldCenter
} from "./helpers"

const DURATION = 1000
const WAVE_START = 150
const WAVE_TRAVEL = 480
const WAVE_END = WAVE_START + WAVE_TRAVEL
const clamp = (value: number) => Phaser.Math.Clamp(value, 0, 1)
const CREST_FOAM = [
  [0.04, 0.2, -0.02],
  [0.14, 0.29, 0.05],
  [0.25, 0.18, -0.04],
  [0.36, 0.32, 0.08],
  [0.49, 0.22, -0.07],
  [0.61, 0.28, 0.03],
  [0.73, 0.19, -0.05],
  [0.84, 0.31, 0.06],
  [0.96, 0.22, -0.02]
] as const
const CREST_SPRAY = [0.08, 0.23, 0.39, 0.57, 0.72, 0.9]
const SPLASH_BUBBLES = [
  [-0.44, 0.62, 0.11, 0],
  [-0.34, 0.9, 0.14, 16],
  [-0.2, 0.55, 0.085, 28],
  [-0.08, 1.02, 0.12, 8],
  [0.06, 0.74, 0.16, 18],
  [0.2, 0.96, 0.11, 4],
  [0.34, 0.66, 0.13, 24],
  [0.46, 0.5, 0.09, 10],
  [0.12, 0.44, 0.075, 30]
] as const
const SPLASH_FOAM = [
  [-0.36, -0.18, 0.18],
  [-0.23, -0.34, 0.2],
  [-0.1, -0.27, 0.16],
  [0.04, -0.43, 0.25],
  [0.2, -0.33, 0.19],
  [0.37, -0.14, 0.17],
  [-0.02, -0.17, 0.14],
  [0.19, -0.15, 0.15]
] as const
const WATER_SURFACE_BANDS = [
  {
    offset: -0.22,
    thickness: 0.56,
    amplitude: 0.38,
    color: 0x03458f,
    alpha: 0.8,
    phase: 0.4
  },
  {
    offset: 0.2,
    thickness: 0.55,
    amplitude: 0.34,
    color: 0x0d7bc9,
    alpha: 0.72,
    phase: 2.2
  },
  {
    offset: -0.05,
    thickness: 0.5,
    amplitude: 0.42,
    color: 0x28c5f3,
    alpha: 0.84,
    phase: 4.1
  }
] as const

export const originPulseAnimation: AbilityAnimation = (args) => {
  const { scene, positionX, positionY, targetY, flip } = args
  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const validRow =
    Number.isInteger(targetY) && targetY >= 0 && targetY < BOARD_HEIGHT
  const rowStart = validRow
    ? transformEntityCoordinates(0, targetY, flip)
    : [0, 0]
  const rowEnd = validRow
    ? transformEntityCoordinates(BOARD_WIDTH - 1, targetY, flip)
    : [0, 0]
  const startX = rowStart[0] - CELL_WIDTH / 2
  const endX = rowEnd[0] + CELL_WIDTH / 2
  const sweepDirection = casterX < (startX + endX) / 2 ? 1 : -1
  const sweepStartX = sweepDirection > 0 ? startX : endX
  const sweepEndX = sweepDirection > 0 ? endX : startX
  const rowY = rowStart[1] - 18
  const waveDistance = Math.abs(sweepEndX - sweepStartX)
  const impacts = validRow
    ? getImpactCells(args.data)
        .filter((cell) => cell.y === targetY)
        .map((cell) => {
          const [cellX, cellY] = transformEntityCoordinates(
            cell.x,
            cell.y,
            flip
          )
          const targetSprite = args.pokemonsOnBoard.find(
            (pokemon) =>
              pokemon.positionX === cell.x && pokemon.positionY === cell.y
          )
          const shadow = targetSprite?.shadow
          const shadowCenter =
            shadow?.active && targetSprite?.active
              ? getShadowWorldCenter(shadow)
              : null
          return {
            cellX: cell.x,
            x: shadowCenter?.x ?? targetSprite?.x ?? cellX,
            y:
              shadowCenter?.y ??
              (targetSprite?.active ? targetSprite.y : cellY) + 5,
            targetSprite,
            arrivalTime:
              WAVE_START +
              clamp(((cellX - sweepStartX) * sweepDirection) / waveDistance) *
                WAVE_TRAVEL
          }
        })
    : []

  const water = scene.add.graphics().setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const foreground = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(water)
  let tween: Phaser.Tweens.Tween | undefined
  water.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween?.stop()
    foreground.destroy()
  })

  const draw = (elapsed: number) => {
    if (!water.active || !foreground.active) return
    water.clear()
    foreground.clear()

    const chargeAlpha = clamp(elapsed / 35) * (1 - clamp((elapsed - 110) / 90))
    if (chargeAlpha > 0) {
      const chargeScale = 0.85 + 0.15 * clamp(elapsed / 110)
      foreground.fillStyle(0x43cfff, chargeAlpha * 0.18)
      foreground.fillEllipse(
        casterX,
        casterY - 22,
        34 * chargeScale,
        18 * chargeScale
      )
      foreground.lineStyle(2.5, 0x7cecff, chargeAlpha * 0.72)
      foreground.strokeEllipse(
        casterX,
        casterY - 22,
        104 * chargeScale,
        48 * chargeScale
      )

      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2 - Math.PI / 2
        const radius = 44 + Math.sin(elapsed / 35 + i) * 3
        foreground.fillStyle(0xc9faff, chargeAlpha * 0.85)
        foreground.fillCircle(
          casterX + Math.cos(angle) * radius,
          casterY - 22 + Math.sin(angle) * radius * 0.5,
          2.5
        )
      }
    }

    if (validRow) {
      const progress = clamp((elapsed - WAVE_START) / WAVE_TRAVEL)
      const frontX = sweepStartX + (sweepEndX - sweepStartX) * progress
      const waveAlpha =
        elapsed <= WAVE_END ? 1 : 1 - clamp((elapsed - WAVE_END) / 350)
      const foamExitFade = 1 - clamp((elapsed - WAVE_END) / 60)

      if (progress > 0 && waveAlpha > 0) {
        const trailLength = Math.abs(frontX - sweepStartX)
        const sampleCount = Math.max(2, Math.ceil(trailLength / 24))
        const waterHalfHeight = (CELL_WIDTH * GROUND_EFFECT_HEIGHT_RATIO) / 2
        const waterEdge = (x: number, side: number) => {
          const phase = ((x - sweepStartX) * sweepDirection) / 48 - elapsed / 95
          const distance = (x - sweepStartX) * sweepDirection
          const tailTaper = clamp(distance / (CELL_WIDTH * 0.75))
          const center =
            rowY +
            Math.sin(phase * 0.38 + 1.1) * 8 +
            Math.sin(phase * 0.71 - 0.6) * 4.5
          const depth =
            (waterHalfHeight +
              Math.sin(phase) * 10 +
              Math.sin(phase * 0.53 + 1.4) * 6) *
            tailTaper
          const minimumDepth = waterHalfHeight * 0.4 * tailTaper
          return center + side * Math.max(minimumDepth, depth)
        }
        const crestTop = waterEdge(frontX, -1)
        const crestBottom = waterEdge(frontX, 1)
        const crestCenterY = (crestTop + crestBottom) / 2
        const crestHeight = (crestBottom - crestTop) / 2

        water.beginPath()
        for (let i = 0; i <= sampleCount; i++) {
          const x =
            sweepStartX + (sweepDirection * trailLength * i) / sampleCount
          const y = waterEdge(x, -1)
          if (i === 0) water.moveTo(x, y)
          else water.lineTo(x, y)
        }
        for (let i = sampleCount; i >= 0; i--) {
          const x =
            sweepStartX + (sweepDirection * trailLength * i) / sampleCount
          water.lineTo(x, waterEdge(x, 1))
        }
        water.closePath()
        water.fillStyle(0x0757bd, waveAlpha * 0.76)
        water.fillPath()

        const textureSampleCount = Math.max(2, Math.ceil(trailLength / 12))
        for (
          let bandIndex = 0;
          bandIndex < WATER_SURFACE_BANDS.length;
          bandIndex++
        ) {
          const band = WATER_SURFACE_BANDS[bandIndex]
          const points: { x: number; top: number; bottom: number }[] = []
          for (let sample = 0; sample <= textureSampleCount; sample++) {
            const progressAlongWave = sample / textureSampleCount
            const distance = trailLength * progressAlongWave
            const x = sweepStartX + sweepDirection * distance
            const upperEdge = waterEdge(x, -1) + 1
            const lowerEdge = waterEdge(x, 1) - 1
            const sheetCenter = (upperEdge + lowerEdge) / 2
            const tailTaper = clamp(distance / (CELL_WIDTH * 0.75))
            const phase = distance / (CELL_WIDTH * 0.58) - elapsed / 140
            const bandPhase = phase + band.phase
            const centerOffset =
              band.offset +
              Math.sin(bandPhase * 0.92) * band.amplitude +
              Math.sin(bandPhase * 1.83 + 0.7) * band.amplitude * 0.34 +
              Math.sin(bandPhase * 2.2 + band.phase) * band.amplitude * 0.12
            const thicknessScale =
              0.66 +
              0.24 * Math.sin(bandPhase * 1.12 + band.phase) +
              0.1 * Math.sin(bandPhase * 2.2 + band.phase)
            const centerOffsetLimit = (lowerEdge - upperEdge) * 0.2
            const center = Phaser.Math.Clamp(
              sheetCenter + centerOffset * waterHalfHeight * tailTaper,
              sheetCenter - centerOffsetLimit,
              sheetCenter + centerOffsetLimit
            )
            const availableThickness = Math.max(
              0,
              Math.min(center - upperEdge, lowerEdge - center)
            )
            const halfThickness = Math.min(
              waterHalfHeight * band.thickness * thicknessScale * tailTaper,
              availableThickness
            )
            points.push({
              x,
              top: center - halfThickness,
              bottom: center + halfThickness
            })
          }

          water.beginPath()
          for (let sample = 0; sample < points.length; sample++) {
            const point = points[sample]
            if (sample === 0) water.moveTo(point.x, point.top)
            else water.lineTo(point.x, point.top)
          }
          for (let sample = points.length - 1; sample >= 0; sample--) {
            const point = points[sample]
            water.lineTo(point.x, point.bottom)
          }
          water.closePath()
          water.fillStyle(band.color, waveAlpha * band.alpha)
          water.fillPath()
        }

        const crestWidth =
          CELL_WIDTH * (0.18 + 0.1 * Math.sin(progress * Math.PI))
        const crestX = (t: number, trailing: boolean) => {
          const ripple =
            Math.sin(t * Math.PI) * CELL_WIDTH * 0.24 +
            Math.sin(t * Math.PI * 2 - elapsed / 65) * CELL_WIDTH * 0.08 +
            Math.sin(t * Math.PI * 3 + elapsed / 83) * CELL_WIDTH * 0.045
          const offset = trailing
            ? Math.min(ripple - crestWidth, -CELL_WIDTH * 0.08)
            : ripple
          return frontX + sweepDirection * offset
        }

        water.beginPath()
        for (let i = 0; i <= 12; i++) {
          const t = i / 12
          const y = crestCenterY - crestHeight + t * crestHeight * 2
          const x = crestX(t, false)
          if (i === 0) water.moveTo(x, y)
          else water.lineTo(x, y)
        }
        for (let i = 12; i >= 0; i--) {
          const t = i / 12
          water.lineTo(
            crestX(t, true),
            crestCenterY - crestHeight + t * crestHeight * 2
          )
        }
        water.closePath()
        water.fillStyle(0x15a9e8, waveAlpha * 0.48)
        water.fillPath()
        const drawCrestEdge = () => {
          water.beginPath()
          for (let i = 0; i <= 12; i++) {
            const t = i / 12
            const y = crestCenterY - crestHeight + t * crestHeight * 2
            const x = crestX(t, false)
            if (i === 0) water.moveTo(x, y)
            else water.lineTo(x, y)
          }
        }
        water.lineStyle(
          Math.max(1, Math.min(18, crestHeight * 0.4)),
          0x29bce5,
          waveAlpha * 0.14 * foamExitFade
        )
        drawCrestEdge()
        water.strokePath()
        water.lineStyle(
          Math.max(1, Math.min(9, crestHeight * 0.2)),
          0x8beeff,
          waveAlpha * 0.24 * foamExitFade
        )
        drawCrestEdge()
        water.strokePath()
        water.lineStyle(
          Math.max(1, Math.min(3, crestHeight * 0.08)),
          0x54e3ff,
          waveAlpha * 0.68 * foamExitFade
        )
        drawCrestEdge()
        water.strokePath()

        const foamAlpha = waveAlpha * clamp(progress * 5) * foamExitFade
        const seamWidth = Math.max(2, Math.min(8, crestHeight * 0.2))
        foreground.lineStyle(seamWidth, 0x8beeff, foamAlpha * 0.46)
        foreground.beginPath()
        for (let i = 0; i <= 12; i++) {
          const t = i / 12
          const y = crestCenterY - crestHeight + t * crestHeight * 2
          const x = crestX(t, false) - sweepDirection * CELL_WIDTH * 0.02
          if (i === 0) foreground.moveTo(x, y)
          else foreground.lineTo(x, y)
        }
        foreground.strokePath()

        for (let i = 0; i < CREST_FOAM.length; i++) {
          const [t, sizeScale, offset] = CREST_FOAM[i]
          const foamT = 0.14 + t * 0.72
          const phase = elapsed / 38 + i * 1.4
          const x =
            crestX(foamT, false) +
            sweepDirection *
              (offset * CELL_WIDTH + Math.sin(phase) * CELL_WIDTH * 0.045)
          const y =
            crestCenterY -
            crestHeight +
            foamT * crestHeight * 2 +
            Math.sin(phase * 0.8) * CELL_WIDTH * 0.035
          const size = Math.min(
            CELL_WIDTH * sizeScale * 0.68,
            crestHeight * 0.44
          )
          const edgeFade = clamp(Math.min(t, 1 - t) * 6)
          const localFoamAlpha = foamAlpha * (0.38 + edgeFade * 0.62)
          foreground.fillStyle(0x24afd5, localFoamAlpha * 0.24)
          foreground.fillEllipse(x, y + size * 0.06, size * 1.7, size * 1.12)
          foreground.fillStyle(
            i % 3 === 0 ? 0x8beeff : 0xcdf8ff,
            localFoamAlpha * 0.76
          )
          foreground.fillEllipse(x, y, size * 1.42, size * 0.94)
          foreground.fillStyle(0xffffff, localFoamAlpha * 0.8)
          foreground.fillEllipse(
            x - sweepDirection * size * 0.1,
            y - size * 0.2,
            size * 0.68,
            size * 0.52
          )
        }

        for (let i = 0; i < CREST_SPRAY.length; i++) {
          const t = CREST_SPRAY[i]
          const foamT = 0.1 + t * 0.8
          const phase = elapsed / 50 + i * 2.1
          const y =
            crestCenterY -
            crestHeight +
            foamT * crestHeight * 2 +
            Math.sin(phase) * CELL_WIDTH * 0.02
          const x =
            crestX(foamT, false) +
            sweepDirection *
              (CELL_WIDTH * (0.05 + (i % 3) * 0.055) +
                Math.sin(phase) * CELL_WIDTH * 0.04)
          const size = Math.min(
            CELL_WIDTH * (0.045 + (i % 3) * 0.018),
            crestHeight * 0.16
          )
          foreground.fillStyle(0xf4ffff, foamAlpha * 0.88)
          foreground.fillEllipse(x, y, size, size * 0.62)
        }
      }

      for (const impact of impacts) {
        const impactTime = elapsed - impact.arrivalTime
        const impactProgress = clamp(impactTime / 220)
        const impactExpansion = 1 - (1 - impactProgress) ** 2
        const impactAlpha =
          clamp(impactTime / 22) * (1 - clamp((impactTime - 150) / 190))
        if (impactAlpha <= 0) continue

        const shadow = impact.targetSprite?.shadow
        const impactCenter =
          impact.targetSprite?.active && shadow?.active
            ? getShadowWorldCenter(shadow)
            : impact.targetSprite?.active
              ? { x: impact.targetSprite.x, y: impact.targetSprite.y + 5 }
              : { x: impact.x, y: impact.y }
        const impactX = impactCenter.x
        const baseY = impactCenter.y
        const targetPhase = impact.cellX * 1.37
        const targetScale = 0.91 + (impact.cellX % 3) * 0.055
        const poolWidth = CELL_WIDTH * 1.05
        const poolHeight = poolWidth * GROUND_EFFECT_HEIGHT_RATIO
        water.fillStyle(0x0869c5, impactAlpha * 0.56)
        water.fillEllipse(impactX, baseY, poolWidth, poolHeight)
        const innerPoolWidth = poolWidth * 0.64
        water.fillStyle(0x3bcfff, impactAlpha * 0.62)
        water.fillEllipse(
          impactX,
          baseY - 2,
          innerPoolWidth,
          innerPoolWidth * GROUND_EFFECT_HEIGHT_RATIO
        )

        for (let i = 0; i < SPLASH_FOAM.length; i++) {
          const [offsetX, offsetY, sizeScale] = SPLASH_FOAM[i]
          const foamPhase = targetPhase + i * 1.8
          const puffX =
            impactX +
            (offsetX + Math.sin(impactTime / 44 + foamPhase) * 0.025) *
              CELL_WIDTH *
              impactExpansion *
              targetScale
          const puffY =
            baseY +
            offsetY * CELL_WIDTH * impactExpansion * targetScale +
            Math.sin(impactTime / 48 + foamPhase) * CELL_WIDTH * 0.02
          const size = CELL_WIDTH * sizeScale * targetScale
          const foamAlpha = impactAlpha * 0.94
          foreground.fillStyle(0x32b9dc, foamAlpha * 0.34)
          foreground.fillEllipse(
            puffX,
            puffY + size * 0.04,
            size * 1.5,
            size * 1.04
          )
          foreground.fillStyle(
            i % 2 === 0 ? 0x9af2ff : 0xdafaff,
            foamAlpha * 0.76
          )
          foreground.fillEllipse(puffX, puffY, size * 1.16, size * 0.82)
          foreground.fillStyle(0xffffff, foamAlpha * 0.8)
          foreground.fillEllipse(
            puffX - size * 0.12,
            puffY - size * 0.16,
            size * 0.62,
            size * 0.48
          )
        }

        for (let i = 0; i < SPLASH_BUBBLES.length; i++) {
          const [offsetX, lift, sizeScale, delay] = SPLASH_BUBBLES[i]
          const bubbleTime = impactTime - delay
          const bubbleProgress = clamp(bubbleTime / 190)
          const bubbleAlpha =
            clamp(bubbleTime / 16) * (1 - clamp((bubbleTime - 118) / 92))
          if (bubbleAlpha <= 0) continue

          const endX = impactX + offsetX * CELL_WIDTH * targetScale
          const endY = baseY - lift * CELL_WIDTH * targetScale
          const curve = {
            start: { x: impactX, y: baseY },
            control: {
              x:
                impactX +
                offsetX * CELL_WIDTH * targetScale * 0.62 +
                Math.sin(targetPhase + i * 1.7) * CELL_WIDTH * 0.035,
              y: baseY - lift * CELL_WIDTH * targetScale * 1.22
            },
            end: { x: endX, y: endY }
          }
          const bubble = getQuadraticBezierPoint(curve, bubbleProgress)
          const size =
            CELL_WIDTH *
            sizeScale *
            targetScale *
            (0.78 + bubbleProgress * 0.22)
          foreground.fillStyle(0x43c9e7, bubbleAlpha * 0.72)
          foreground.fillEllipse(bubble.x, bubble.y, size, size * 0.78)
          foreground.fillStyle(
            i % 3 === 0 ? 0xd5faff : 0xf5ffff,
            bubbleAlpha * 0.9
          )
          foreground.fillEllipse(
            bubble.x - size * 0.04,
            bubble.y - size * 0.06,
            size * 0.72,
            size * 0.6
          )
          foreground.fillStyle(0xffffff, bubbleAlpha * 0.86)
          foreground.fillEllipse(
            bubble.x - size * 0.2,
            bubble.y - size * 0.21,
            size * 0.3,
            size * 0.24
          )
        }
      }
    }
  }

  tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, args.delay ?? 0),
    onUpdate: (counter) => draw(counter.getValue() ?? 0),
    onComplete: () => water.destroy()
  })
  draw(0)
}
