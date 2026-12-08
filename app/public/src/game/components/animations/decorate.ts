import Phaser, { type GameObjects } from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Sweets } from "../../../../../types/enum/Item"
import { Pkm } from "../../../../../types/enum/Pokemon"
import { max } from "../../../../../utils/number"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  GROUND_EFFECT_HEIGHT_RATIO,
  getShadowWorldCenter,
  isBoardCell
} from "./helpers"

const DURATION = 1500
const DOME_FADE_START = 1080
const ORBIT_START = 350
const CASTER_PULSE_INTERVAL = 240
const CASTER_PULSE_DURATION = 430
const { Clamp } = Phaser.Math

type DecoratePalette = {
  dome: number
  particles: readonly number[]
  orbits: readonly [number, number]
  highlight: number
}

function createPalette(
  dome: number,
  particles: readonly number[],
  orbits: readonly [number, number],
  highlight: number
): DecoratePalette {
  return { dome, particles, orbits, highlight }
}

const DEFAULT_PALETTE = createPalette(
  0xf9e3d7,
  [0xf9e3d7, 0xdab4af, 0xe9a0c1, 0xffe6ec, 0xffffef],
  [0xe9a0c1, 0xdab4af],
  0xffffef
)

const DECORATE_PALETTES: Partial<Record<Pkm, DecoratePalette>> = {
  [Pkm.ALCREMIE_VANILLA]: DEFAULT_PALETTE,
  [Pkm.ALCREMIE_RUBY]: createPalette(
    0xedbedf,
    [0xedbedf, 0xe9a3ca, 0xe387a9, 0xb95383, 0xfdd8ee],
    [0xe387a9, 0xb95383],
    0xfdd8ee
  ),
  [Pkm.ALCREMIE_MATCHA]: createPalette(
    0xe2eec3,
    [0xe2eec3, 0xadc18a, 0x81a168, 0x729359, 0xf4ffd9],
    [0x81a168, 0xadc18a],
    0xf4ffd9
  ),
  [Pkm.ALCREMIE_MINT]: createPalette(
    0xaee3e0,
    [0xaee3e0, 0xdaf6f2, 0x4c8b90, 0xa1cdd1, 0xe7eff1],
    [0x4c8b90, 0xa1cdd1],
    0xffffff
  ),
  [Pkm.ALCREMIE_LEMON]: createPalette(
    0xf6efb8,
    [0xf6efb8, 0xe8c73e, 0xd5c57f, 0xf1efe7, 0xfeffdb],
    [0xe8c73e, 0xd5c57f],
    0xfeffdb
  ),
  [Pkm.ALCREMIE_SALTED]: createPalette(
    0xddf1f1,
    [0xddf1f1, 0xbfd1d1, 0x85b9be, 0xa9c9cc, 0xfaffff],
    [0x85b9be, 0xa9c9cc],
    0xffffff
  ),
  [Pkm.ALCREMIE_RUBY_SWIRL]: createPalette(
    0xfaf1c8,
    [0xfaf1c8, 0xcc6e64, 0xfac5c9, 0xfcb0b0, 0xfcfcd6],
    [0xcc6e64, 0xfac5c9],
    0xfcfcd6
  ),
  [Pkm.ALCREMIE_CARAMEL_SWIRL]: createPalette(
    0xf6d89d,
    [0xf6d89d, 0xd58a5b, 0xf1bf80, 0xece4c9, 0xfbe7b5],
    [0xd58a5b, 0xf1bf80],
    0xfbe7b5
  ),
  [Pkm.ALCREMIE_RAINBOW_SWIRL]: createPalette(
    0xf6f19d,
    [0xf6f19d, 0xdabc66, 0xfddce2, 0x9dd7e8, 0xcc9a41],
    [0xf05a9d, 0x73cbe0],
    0xffffd9
  )
}

function drawEllipseArc(
  graphics: GameObjects.Graphics,
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  start: number,
  end: number,
  color: number,
  width: number,
  alpha: number
) {
  if (alpha <= 0) return
  const steps = 20
  graphics.lineStyle(width, color, alpha)
  graphics.beginPath()
  for (let i = 0; i <= steps; i++) {
    const angle = start + ((end - start) * i) / steps
    const x = centerX + Math.cos(angle) * radiusX
    const y = centerY + Math.sin(angle) * radiusY
    if (i === 0) graphics.moveTo(x, y)
    else graphics.lineTo(x, y)
  }
  graphics.strokePath()
}

function drawSparkle(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  size: number,
  color: number,
  alpha: number
) {
  if (alpha <= 0) return
  graphics.lineStyle(1.2, color, alpha * 0.8)
  graphics.lineBetween(x - size, y, x + size, y)
  graphics.lineBetween(x, y - size, x, y + size)
  graphics.fillStyle(color, alpha)
  graphics.fillCircle(x, y, Math.max(0.8, size * 0.2))
}

function drawDome(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  radiusX: number,
  palette: DecoratePalette,
  alpha: number
) {
  const groundRadiusY = radiusX * GROUND_EFFECT_HEIGHT_RATIO
  const height = radiusX * 0.95
  const shell = Array.from({ length: 25 }, (_, index) => {
    const angle = Math.PI + (index / 24) * Math.PI
    return new Phaser.Math.Vector2(
      Math.cos(angle) * radiusX,
      Math.sin(angle) * height
    )
  })
  const base = Array.from({ length: 25 }, (_, index) => {
    const angle = (index / 24) * Math.PI
    return new Phaser.Math.Vector2(
      Math.cos(angle) * radiusX,
      Math.sin(angle) * groundRadiusY
    )
  })

  back.fillStyle(palette.dome, alpha * 0.14)
  back.fillEllipse(0, 0, radiusX * 2, groundRadiusY * 2)
  back.fillStyle(palette.dome, alpha * 0.2)
  back.fillPoints([...shell, ...base], true)
  drawEllipseArc(
    back,
    0,
    0,
    radiusX,
    height,
    Math.PI,
    Math.PI * 2,
    palette.orbits[0],
    4,
    alpha * 0.55
  )
  drawEllipseArc(
    back,
    0,
    0,
    radiusX,
    height,
    Math.PI,
    Math.PI * 2,
    palette.highlight,
    1.5,
    alpha * 0.9
  )
  drawEllipseArc(
    back,
    0,
    0,
    radiusX,
    groundRadiusY,
    Math.PI,
    Math.PI * 2,
    palette.orbits[0],
    2,
    alpha * 0.45
  )
  drawEllipseArc(
    front,
    0,
    0,
    radiusX,
    groundRadiusY,
    0,
    Math.PI,
    palette.orbits[0],
    3,
    alpha * 0.7
  )
  drawEllipseArc(
    front,
    0,
    0,
    radiusX,
    groundRadiusY,
    0,
    Math.PI,
    palette.highlight,
    1.2,
    alpha * 0.85
  )
}

function drawCasterBursts(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  time: number,
  palette: DecoratePalette
) {
  for (let burst = 0; burst < 3; burst++) {
    const age = time - burst * CASTER_PULSE_INTERVAL
    if (age < 0 || age > CASTER_PULSE_DURATION) continue
    const progress = age / CASTER_PULSE_DURATION
    const expansion = Phaser.Math.Easing.Cubic.Out(progress)
    const alpha =
      Clamp(age / 35, 0, 1) * (1 - Phaser.Math.Easing.Quadratic.In(progress))
    const radiusX = 14 + expansion * 36
    const radiusY = 16 + expansion * 40
    const centerY = -CELL_HEIGHT * 0.28

    drawDome(back, front, radiusX, palette, alpha)

    for (let particle = 0; particle < 6; particle++) {
      const angle = (particle / 6) * Math.PI * 2 + burst * 0.8
      const x = Math.cos(angle) * (radiusX + 7)
      const y = centerY + Math.sin(angle) * (radiusY + 7)
      const layer = Math.sin(angle) >= 0 ? front : back
      const color =
        palette.particles[(particle + burst) % palette.particles.length]
      const twinkle = 0.55 + 0.45 * Math.sin(age * 0.02 + particle * 2)
      drawSparkle(layer, x, y, 2 + twinkle * 1.5, color, alpha * twinkle)
    }
  }
}

function drawTargetDome(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  time: number,
  palette: DecoratePalette
) {
  const rise = Phaser.Math.Easing.Cubic.Out(Clamp(time / 300, 0, 1))
  const fade =
    Clamp(time / 60, 0, 1) *
    Clamp((DURATION - time) / (DURATION - DOME_FADE_START), 0, 1)
  const radiusX = CELL_WIDTH * (0.47 + rise * 0.06)
  const radiusY = CELL_HEIGHT * (0.53 + rise * 0.06)
  const centerY = -CELL_HEIGHT * 0.28

  drawDome(back, front, radiusX, palette, fade)

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + time * 0.0012
    const x = Math.cos(angle) * radiusX * 0.88
    const y = centerY + Math.sin(angle) * radiusY * 0.88 - ((time / 180) % 8)
    const layer = Math.sin(angle) >= 0 ? front : back
    const color = palette.particles[i % palette.particles.length]
    const twinkle = 0.55 + 0.45 * Math.sin(time * 0.015 + i * 2)
    drawSparkle(layer, x, y, 1.5 + twinkle, color, fade * twinkle * 0.8)
  }
}

function drawOrbitRibbons(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  time: number,
  palette: DecoratePalette,
  particles: GameObjects.Sprite[],
  targetX: number,
  targetY: number
) {
  const fade =
    Clamp((time - ORBIT_START) / 170, 0, 1) *
    Clamp((DURATION - time) / 260, 0, 1)
  if (fade <= 0) {
    particles.forEach((particle) => particle.setAlpha(0))
    return
  }

  const centerY = -CELL_HEIGHT * 0.28
  const orbits = [
    {
      radiusX: CELL_WIDTH * 0.62,
      radiusY: CELL_HEIGHT * 0.25,
      offsetX: -8,
      offsetY: 6,
      tilt: -0.16,
      speed: 0.008,
      gap: 0.42
    },
    {
      radiusX: CELL_WIDTH * 0.5,
      radiusY: CELL_HEIGHT * 0.3,
      offsetX: 7,
      offsetY: -1,
      tilt: 0.18,
      speed: -0.0095,
      gap: 0.48
    },
    {
      radiusX: CELL_WIDTH * 0.42,
      radiusY: CELL_HEIGHT * 0.2,
      offsetX: -2,
      offsetY: 9,
      tilt: 0.36,
      speed: 0.011,
      gap: 0.55
    }
  ]

  for (const [index, orbit] of orbits.entries()) {
    const color = palette.orbits[index % palette.orbits.length]
    const cosTilt = Math.cos(orbit.tilt)
    const sinTilt = Math.sin(orbit.tilt)
    const point = (angle: number) => {
      const sweep = Math.sin(angle * 2 + index * 0.2)
      const x = Math.cos(angle) * orbit.radiusX + sweep * 2
      const y = Math.sin(angle) * orbit.radiusY + sweep * 3
      return {
        x: orbit.offsetX + x * cosTilt - y * sinTilt,
        y: centerY + orbit.offsetY + x * sinTilt + y * cosTilt
      }
    }

    for (const [layerIndex, layer] of [back, front].entries()) {
      const start = (layerIndex === 0 ? Math.PI : 0) + orbit.gap
      const end = (layerIndex === 0 ? Math.PI * 2 : Math.PI) - orbit.gap
      const phase = time * orbit.speed + index * 0.1
      const segments = 28
      for (let segment = 0; segment < segments; segment++) {
        const from = point(start + ((end - start) * segment) / segments + phase)
        const to = point(
          start + ((end - start) * (segment + 1)) / segments + phase
        )
        const taper = Math.sin((Math.PI * (segment + 0.5)) / segments)
        layer.lineStyle(
          5 * taper,
          color,
          fade * (layerIndex === 0 ? 0.45 : 0.75)
        )
        layer.lineBetween(from.x, from.y, to.x, to.y)
        layer.lineStyle(1.4 * taper, palette.highlight, fade * 0.6)
        layer.lineBetween(from.x, from.y, to.x, to.y)
      }
    }

    const phase = time * orbit.speed + index * 0.1
    const count = Math.ceil((particles.length - index) / orbits.length)
    for (
      let particleIndex = index;
      particleIndex < particles.length;
      particleIndex += orbits.length
    ) {
      const progress =
        (Math.floor(particleIndex / orbits.length) + 1) / (count + 1)
      const angle = orbit.gap + (Math.PI - orbit.gap * 2) * progress + phase
      const position = point(angle)
      particles[particleIndex]
        .setPosition(targetX + position.x, targetY + position.y)
        .setRotation(angle)
        .setAlpha(fade)
    }
  }
}

export const decorateAnimation: AbilityAnimation = (
  args: AbilityAnimationArgs
) => {
  const { scene, positionX, positionY, targetX, targetY, flip, ap, delay } =
    args
  if (
    !isBoardCell(positionX, positionY) ||
    !isBoardCell(targetX, targetY) ||
    (positionX === targetX && positionY === targetY)
  ) {
    return
  }

  const casterSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.active &&
      pokemon.positionX === positionX &&
      pokemon.positionY === positionY
  )
  const palette =
    (casterSprite && DECORATE_PALETTES[casterSprite.pokemon.name]) ??
    DEFAULT_PALETTE
  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetCellX, targetCellY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
  const targetSprite = args.pokemonsOnBoard.find(
    (pokemon) =>
      pokemon.active &&
      pokemon.positionX === targetX &&
      pokemon.positionY === targetY
  )
  const casterCenter = casterSprite?.shadow?.active
    ? getShadowWorldCenter(casterSprite.shadow)
    : { x: casterCellX, y: casterCellY + CELL_HEIGHT * 0.12 }
  const targetCenter = targetSprite?.shadow?.active
    ? getShadowWorldCenter(targetSprite.shadow)
    : { x: targetCellX, y: targetCellY + CELL_HEIGHT * 0.12 }
  const { x: casterX, y: casterY } = casterCenter
  const { x: targetCenterX, y: targetCenterY } = targetCenter

  const casterBack = scene.add
    .graphics({ x: casterX, y: casterY })
    .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const casterFront = scene.add
    .graphics({ x: casterX, y: casterY })
    .setDepth(DEPTH.BOOST_FRONT)
  const targetBack = scene.add
    .graphics({ x: targetCenterX, y: targetCenterY })
    .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  const targetFront = scene.add
    .graphics({ x: targetCenterX, y: targetCenterY })
    .setDepth(DEPTH.BOOST_FRONT)
  const casterSweetSprites = Array.from({ length: 12 }, (_, index) =>
    scene.add
      .sprite(casterX, casterY, "item", `${Sweets[index % Sweets.length]}.png`)
      .setScale(0.13 * (1 + max(1000)(ap) / 200))
      .setDepth(DEPTH.BOOST_FRONT)
      .setAlpha(0)
  )
  const orbitParticles = Array.from(new Set(Sweets)).map((sweet) =>
    scene.add
      .sprite(targetCenterX, targetCenterY, "item", `${sweet}.png`)
      .setScale(0.13 * (1 + max(1000)(ap) / 200))
      .setDepth(DEPTH.BOOST_FRONT)
      .setAlpha(0)
  )
  const effects: GameObjects.GameObject[] = [
    casterBack,
    casterFront,
    targetBack,
    targetFront,
    ...casterSweetSprites,
    ...orbitParticles
  ]
  effects.forEach((effect) => scene.abilitiesVfxGroup?.add(effect))

  let completed = false
  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, delay ?? 0),
    onUpdate: (counter) => {
      if (effects.some((effect) => !effect.active)) return
      const time = counter.getValue() ?? 0
      casterBack.clear()
      casterFront.clear()
      targetBack.clear()
      targetFront.clear()

      drawCasterBursts(casterBack, casterFront, time, palette)
      drawTargetDome(targetBack, targetFront, time, palette)
      drawOrbitRibbons(
        targetBack,
        targetFront,
        time,
        palette,
        orbitParticles,
        targetCenterX,
        targetCenterY
      )

      casterSweetSprites.forEach((sweet, index) => {
        const burst = Math.floor(index / 4)
        const particle = index % 4
        const age = time - burst * CASTER_PULSE_INTERVAL
        const progress = Clamp(age / CASTER_PULSE_DURATION, 0, 1)
        const spread = Phaser.Math.Easing.Cubic.Out(progress)
        const angle = (particle / 4) * Math.PI * 2 + burst * 0.8
        const radiusX = 14 + spread * 40
        const radiusY = 16 + spread * 40
        const fade =
          age < 0 || age > CASTER_PULSE_DURATION
            ? 0
            : Clamp(age / 45, 0, 1) *
              Clamp((CASTER_PULSE_DURATION - age) / 180, 0, 1)
        sweet
          .setPosition(
            casterX + Math.cos(angle) * radiusX,
            casterY - CELL_HEIGHT * 0.28 + Math.sin(angle) * radiusY
          )
          .setRotation(angle + progress * 0.8)
          .setAlpha(fade)
          .setDepth(
            Math.sin(angle) >= 0
              ? DEPTH.BOOST_FRONT
              : DEPTH.ABILITY_BELOW_POKEMON
          )
      })
    },
    onComplete: () => {
      completed = true
      effects.forEach((effect) => effect.destroy())
    }
  })

  effects.forEach((effect) => {
    effect.once(Phaser.GameObjects.Events.DESTROY, () => {
      if (!completed) tween.stop()
    })
  })
}
