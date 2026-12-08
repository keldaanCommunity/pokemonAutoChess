import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config/game/board"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Pkm } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  drawSmokeCloud,
  drawWavyGust,
  getImpactCells,
  getShadowWorldCenter,
  isBoardCell
} from "./helpers"

const GUST_TRAVEL_DURATION = 300
const GUST_AFTER_ARRIVAL_DURATION = 700
const GUST_DURATION = GUST_TRAVEL_DURATION + GUST_AFTER_ARRIVAL_DURATION
const GUST_FADE_DURATION = 180
const IMPACT_SMOKE_DURATION = GUST_AFTER_ARRIVAL_DURATION
const IMPACT_SMOKE_OPACITY = 0.65
const GUST_OVERSHOOT = CELL_WIDTH * 0.4
const POWDER_PARTICLE_COUNT = 34
const POWDER_PARTICLE_SPREAD = 1.3
const POWDER_IMPACT_SCALE = 0.85
const { Clamp } = Phaser.Math

type PowderPalette = {
  powderColors: readonly number[]
  gustColors: readonly [number, number, number]
  highlightColor: number
  impactColor: number
  impactSizeScale: number
  particleCount: number
  particleSpread: number
}

function createPowderPalette(
  impactColor: number,
  powderColors: readonly number[],
  highlightColor: number
): PowderPalette {
  const [first, second, third] = powderColors
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error("Powder palettes require at least three particle colors")
  }
  const gustColors: readonly [number, number, number] = [first, second, third]
  return {
    powderColors,
    gustColors,
    highlightColor,
    impactColor,
    impactSizeScale: POWDER_IMPACT_SCALE,
    particleCount: POWDER_PARTICLE_COUNT,
    particleSpread: POWDER_PARTICLE_SPREAD
  }
}

const DEFAULT_POWDER_PALETTE = createPowderPalette(
  0xeaa0c1,
  [0xbb1a65, 0xdf74a3, 0x48b5b7, 0x398d99, 0xa7916f, 0xccb899],
  0x48b5b7
)

const POWDER_PALETTES: Partial<Record<Pkm, PowderPalette>> = {
  [Pkm.VIVILLON]: DEFAULT_POWDER_PALETTE,
  [Pkm.VIVILLON_ICY_SNOW]: {
    ...createPowderPalette(
      0x6e6d6d,
      [0x6e6d6d, 0x98a1ab, 0xc9cfd8, 0xffffff, 0xd5ca6f],
      0xffffff
    ),
    gustColors: [0x6e6d6d, 0x98a1ab, 0xc9cfd8]
  },
  [Pkm.VIVILLON_POLAR]: {
    ...createPowderPalette(
      0x3266f3,
      [0x1d44c3, 0x93beff, 0x00a5e3, 0xa7916f, 0xccb899],
      0x93beff
    ),
    gustColors: [0x1d44c3, 0x93beff, 0x00a5e3]
  },
  [Pkm.VIVILLON_TUNDRA]: createPowderPalette(
    0x8ac6ea,
    [0x3387cc, 0x4b9fd2, 0xa7916f, 0xccb899],
    0x4b9fd2
  ),
  [Pkm.VIVILLON_CONTINENTAL]: createPowderPalette(
    0xffee5b,
    [0xd86500, 0xe7bc3a, 0xf3ac12, 0xe74145, 0xa7916f, 0xccb899],
    0xe7bc3a
  ),
  [Pkm.VIVILLON_GARDEN]: createPowderPalette(
    0x28baa2,
    [0x059988, 0x0c815e, 0xb5e776, 0x0c6957, 0xd14256, 0xa7916f],
    0xb5e776
  ),
  [Pkm.VIVILLON_ELEGANT]: createPowderPalette(
    0x6f66a2,
    [0x594790, 0xc377b4, 0xed942e, 0xe74145, 0xa7916f, 0xccb899],
    0xc377b4
  ),
  [Pkm.VIVILLON_MODERN]: createPowderPalette(
    0xe94146,
    [0xbd1a20, 0x0079da, 0xf3de3b, 0x0650b8, 0xa7916f, 0xd8ae31],
    0xf3de3b
  ),
  [Pkm.VIVILLON_MARINE]: createPowderPalette(
    0x0dbdf9,
    [0x0b81d5, 0x069aea, 0x0060ba, 0x025099, 0xa7916f, 0xccb899],
    0x069aea
  ),
  [Pkm.VIVILLON_ARCHIPELAGO]: createPowderPalette(
    0xcf783d,
    [0xd5253b, 0xab5832, 0x249958, 0xcca88a, 0xa7916f, 0xccb899],
    0xcca88a
  ),
  [Pkm.VIVILLON_HIGH_PLAINS]: createPowderPalette(
    0xda763b,
    [0xf0a24e, 0x935232, 0xf1c139, 0xb43636, 0xa7916f, 0x5dae6b],
    0xf1c139
  ),
  [Pkm.VIVILLON_SANDSTORM]: createPowderPalette(
    0xe8cfa3,
    [0xbdae79, 0xa7916f, 0x695c4e, 0xb08768, 0xccb899],
    0xccb899
  ),
  [Pkm.VIVILLON_RIVER]: createPowderPalette(
    0xdfb468,
    [0xba905b, 0x99753b, 0x005780, 0x0071b7, 0x795a3f, 0x86d2e4],
    0x86d2e4
  ),
  [Pkm.VIVILLON_MONSOON]: createPowderPalette(
    0x0079da,
    [0x73d0f7, 0xa7916f, 0xccb899],
    0x73d0f7
  ),
  [Pkm.VIVILLON_SAVANNA]: createPowderPalette(
    0x63bcc7,
    [0xfff660, 0x2995b1, 0x0079da, 0x005dba, 0xa7916f, 0xccb899],
    0xfff660
  ),
  [Pkm.VIVILLON_SUN]: {
    ...createPowderPalette(
      0xc9693c,
      [0x9f4f36, 0xc9693c, 0xe58b42, 0xf1b750, 0xffe1a0],
      0xffe7a6
    ),
    gustColors: [0x8b4432, 0xc86b3d, 0xefb85c]
  },
  [Pkm.VIVILLON_OCEAN]: {
    ...createPowderPalette(
      0xfff660,
      [0xf9b359, 0xf3cd4b, 0x1482b2, 0xff5640, 0xa3d8f9, 0xc32831],
      0xfff660
    ),
    gustColors: [0xf9b359, 0xf3cd4b, 0x1482b2]
  },
  [Pkm.VIVILLON_JUNGLE]: {
    ...createPowderPalette(
      0x496962,
      [0x99e5d7, 0x663e21, 0x996836, 0xcd9964, 0xa7916f, 0xccb899],
      0x99e5d7
    ),
    gustColors: [0x99e5d7, 0x663e21, 0x996836]
  },
  [Pkm.VIVILLON_FANCY]: createPowderPalette(
    0x4ab73d,
    [0xaee467, 0xffff9d, 0xf65c77, 0xbca8e9, 0xa7916f, 0xccb899],
    0xffff9d
  ),
  [Pkm.VIVILLON_POKE_BALL]: createPowderPalette(
    0xf06268,
    [0xc92e47, 0xf99aab, 0x7d354a, 0xa7916f, 0xccb899],
    0xf99aab
  )
}

type PowderImpact = {
  x: number
  y: number
  arrival: number
  sprite?: AbilityAnimationArgs["pokemonsOnBoard"][number]
}

function getTargetPosition(
  target: PowderImpact,
  flip: boolean
): { x: number; y: number } {
  const shadow = target.sprite?.active ? target.sprite.shadow : undefined
  if (shadow?.active) {
    return getShadowWorldCenter(shadow)
  }
  const [x, y] = transformEntityCoordinates(target.x, target.y, flip)
  return { x, y }
}

function drawPowderParticles(
  graphics: GameObjects.Graphics,
  start: { x: number; y: number },
  time: number,
  gust: NonNullable<ReturnType<typeof drawWavyGust>>,
  colors: readonly number[],
  particleCount: number,
  spreadScale: number
) {
  for (let index = 0; index < particleCount; index++) {
    const fraction = ((index + 0.5) / particleCount + time / 480) % 1
    const drift =
      (Math.sin(time * 0.014 + index * 2.4) * (8 + (index % 3) * 4) +
        Math.sin(index * 3.7) * 5) *
      spreadScale
    const x =
      start.x +
      gust.directionX * gust.reach * fraction -
      gust.directionY * drift
    const y =
      start.y +
      gust.directionY * gust.reach * fraction +
      gust.directionX * drift
    const size = 2 + (index % 3) * 0.8
    graphics.fillStyle(
      colors[index % colors.length],
      gust.fade * 0.9 * gust.endpointOpacity(fraction)
    )
    graphics.fillCircle(x, y, size)
  }
}

function drawPowderImpacts(
  graphics: GameObjects.Graphics,
  impacts: PowderImpact[],
  time: number,
  flip: boolean,
  color: number,
  sizeScale: number
) {
  graphics.clear()
  for (const [index, impact] of impacts.entries()) {
    const elapsed = time - impact.arrival
    if (elapsed < 0 || elapsed > IMPACT_SMOKE_DURATION) continue
    const progress = Clamp(elapsed / IMPACT_SMOKE_DURATION, 0, 1)
    const fadeProgress = Clamp(
      (elapsed - (IMPACT_SMOKE_DURATION - GUST_FADE_DURATION)) /
        GUST_FADE_DURATION,
      0,
      1
    )
    const spread = Phaser.Math.Easing.Quadratic.Out(progress)
    const alpha =
      Clamp(elapsed / 25, 0, 1) *
      (1 - Phaser.Math.Easing.Sine.InOut(fadeProgress))
    const position = getTargetPosition(impact, flip)
    drawSmokeCloud(
      graphics,
      position.x + Math.sin(index * 2.3) * spread * 4,
      position.y - spread * 8,
      (22 + spread * 8) * sizeScale,
      (16 + spread * 5) * sizeScale,
      color,
      alpha * IMPACT_SMOKE_OPACITY,
      index * 1.7 + elapsed * 0.012
    )
  }
}

export const powderAnimation: AbilityAnimation = (args) => {
  const { scene, positionX, positionY, targetX, targetY, flip } = args
  const casterSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.active &&
      pokemon.positionX === positionX &&
      pokemon.positionY === positionY
  )
  const casterName = casterSprite?.pokemon.name
  const palette =
    (casterName && POWDER_PALETTES[casterName]) ?? DEFAULT_POWDER_PALETTE
  const {
    powderColors,
    gustColors,
    highlightColor,
    impactColor,
    impactSizeScale,
    particleCount,
    particleSpread
  } = palette

  if (!isBoardCell(positionX, positionY) || !isBoardCell(targetX, targetY))
    return

  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const targetCell = transformEntityCoordinates(targetX, targetY, flip)
  const pathStart = { x: casterCell[0], y: casterCell[1] - 22 }
  const pathEnd = { x: targetCell[0], y: targetCell[1] - 18 }
  const pathDeltaX = pathEnd.x - pathStart.x
  const pathDeltaY = pathEnd.y - pathStart.y
  const pathLength = Math.hypot(pathDeltaX, pathDeltaY)
  const pathDirectionX = pathLength > 0 ? pathDeltaX / pathLength : 0
  const pathDirectionY = pathLength > 0 ? pathDeltaY / pathLength : 0
  const visualLength = pathLength + GUST_OVERSHOOT
  const targetSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.active &&
      pokemon.positionX === targetX &&
      pokemon.positionY === targetY
  )
  const impacts = getImpactCells(args.data).map((cell): PowderImpact => {
    const [cellX, cellY] = transformEntityCoordinates(cell.x, cell.y, flip)
    const hitProgress = Clamp(
      visualLength > 0
        ? ((cellX - pathStart.x) * pathDirectionX +
            (cellY - 18 - pathStart.y) * pathDirectionY) /
            visualLength
        : 1,
      0,
      1
    )
    return {
      ...cell,
      arrival: GUST_TRAVEL_DURATION * (1 - Math.sqrt(1 - hitProgress)),
      sprite: args.pokemonsOnBoard.find(
        (pokemon) =>
          pokemon.active &&
          pokemon.positionX === cell.x &&
          pokemon.positionY === cell.y
      )
    }
  })

  const wind = scene.add.graphics().setDepth(DEPTH.BOOST_FRONT)
  const smoke = scene.add.graphics().setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(wind)
  scene.abilitiesVfxGroup?.add(smoke)

  let completed = false
  const tween = scene.tweens.addCounter({
    from: 0,
    to: GUST_DURATION,
    duration: GUST_DURATION,
    delay: Math.max(0, args.delay ?? 0),
    onUpdate: (counter) => {
      if (!wind.active || !smoke.active) return
      const time = counter.getValue() ?? 0
      const start = casterSprite?.active
        ? casterSprite.getWorldTransformMatrix().transformPoint(0, -22)
        : { x: casterCell[0], y: casterCell[1] - 22 }
      const end = targetSprite?.active
        ? targetSprite.getWorldTransformMatrix().transformPoint(0, -18)
        : { x: targetCell[0], y: targetCell[1] - 18 }
      const directionX = end.x - start.x
      const directionY = end.y - start.y
      const distance = Math.hypot(directionX, directionY)
      const gustEnd =
        distance > 0
          ? {
              x: end.x + (directionX / distance) * GUST_OVERSHOOT,
              y: end.y + (directionY / distance) * GUST_OVERSHOOT
            }
          : end
      wind.clear()
      const gust = drawWavyGust(
        wind,
        start,
        gustEnd,
        time,
        GUST_TRAVEL_DURATION,
        GUST_DURATION,
        GUST_FADE_DURATION,
        gustColors,
        highlightColor,
        2,
        false,
        false
      )
      if (gust) {
        drawPowderParticles(
          wind,
          start,
          time,
          gust,
          powderColors,
          particleCount,
          particleSpread
        )
      }
      drawPowderImpacts(
        smoke,
        impacts,
        time,
        flip,
        impactColor,
        impactSizeScale
      )
    },
    onComplete: () => {
      completed = true
      wind.destroy()
      smoke.destroy()
    }
  })
  for (const effect of [wind, smoke]) {
    effect.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (!completed) tween.stop()
    })
  }
}
