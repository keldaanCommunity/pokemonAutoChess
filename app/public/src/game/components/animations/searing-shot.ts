import Phaser, { type GameObjects } from "phaser"
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  CELL_HEIGHT,
  CELL_WIDTH
} from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getBoardBounds,
  getImpactCells,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage and burn are applied at the cast.
const PILLAR_TONGUES = 26
const PILLAR_SPAWN_END = 300
const PILLAR_BASE_END = PILLAR_SPAWN_END + 160
const PILLAR_TINT_PEAK = 120
const PILLAR_TINT_HOLD = 300
const PILLAR_TINT_END = 480
const WAVE_START = 180
const WAVE_DURATION = 270
const WAVE_TONGUES = 36
const CONTACT_BASE = WAVE_START + 70
const CONTACT_PER_CELL = 55
const SPARK_DURATION = 140
const SPARK_FADE = 40
const EXPLOSION_DURATION = 240
const GERBE_LIFETIME = 220
const TINT_RISE = 60
const TINT_END = 280
const PATCH_FADE = 200
const SMOKE_PUFFS = 3
const STREAK_FALL = 90
const STREAK_HOLD = 60
const STREAK_SHRINK = 110
const STREAK_HEIGHT = 110
const STREAK_LENGTH = 40
const PATCH_CONTOUR_POINTS = 12
const SEARING_SHOT_DURATION = 1100

const AREA_RADIUS = 2
const PILLAR_HALF_WIDTH = 20
const WAVE_RADIUS = 2.3 * CELL_WIDTH

// Palette of the FIRE sprite: dark red outline, red-orange, salmon, yellow.
const OUTLINE = 0x9c0000
const RED_ORANGE = 0xd63900
const SALMON = 0xff845a
const YELLOW = 0xfff700
const SMOKE_LIGHT = 0x5a1010
const SMOKE_DARK = 0x2a0808
const CASTER_GLOW = 0xffb43c
const BURN_TINT = 0xff5a1e

// Pixel flames from the FIRE ability sprite: frame 0 is the spawn spark (a
// white disc, shown at Victini's feet at ignition and on each victim at contact),
// frames 1–8 a flame's life from spark through full flames (3–6) to a wisp.
const FLAME_FRAME_COUNT = 8
const FLAME_LOOP_FIRST = 2
const FLAME_LOOP_FRAMES = 4
const FLAME_LOOP_MS = 70
const FLAME_ORIGIN_Y = 23 / 24
const FIRE_SPARK_FRAME = "FIRE/000.png"

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/** Cells of the strict Euclidean radius used by `Board.getCellsInRadius`, caster excluded. */
function getAreaCells(centerX: number, centerY: number) {
  const radius = AREA_RADIUS + 0.5
  const cells: { x: number; y: number; distance: number }[] = []
  for (let y = centerY - AREA_RADIUS; y <= centerY + AREA_RADIUS; y++) {
    for (let x = centerX - AREA_RADIUS; x <= centerX + AREA_RADIUS; x++) {
      if (x < 0 || y < 0 || x >= BOARD_WIDTH || y >= BOARD_HEIGHT) continue
      const distance = Math.hypot(x - centerX, y - centerY)
      if (distance > 0 && distance < radius) cells.push({ x, y, distance })
    }
  }
  return cells
}

/** Atlas frame of the FIRE sprite for flame frame `index` (0–7). */
function getFlameFrameName(index: number) {
  return `FIRE/${String(index + 1).padStart(3, "0")}.png`
}

/** Frame for a flame that lives once, `age` going from 0 to 1. */
function getLifeFrame(age: number) {
  return Math.min(FLAME_FRAME_COUNT - 1, Math.floor(age * FLAME_FRAME_COUNT))
}

/** Frame for a flame that keeps burning. */
function getLoopFrame(elapsed: number, offset: number) {
  return (
    FLAME_LOOP_FIRST +
    (Math.floor(elapsed / FLAME_LOOP_MS + offset) % FLAME_LOOP_FRAMES)
  )
}

/** Fixed set of flame images at one depth, shown in draw order each update. */
function createFlamePool(
  scene: Phaser.Scene,
  depth: number,
  size: number,
  companions: { destroy(): unknown }[]
) {
  const images: GameObjects.Image[] = []
  if (scene.textures.get("abilities").has(getFlameFrameName(0))) {
    for (let index = 0; index < size; index++) {
      const image = scene.add
        .image(0, 0, "abilities", getFlameFrameName(0))
        .setOrigin(0.5, FLAME_ORIGIN_Y)
        .setDepth(depth)
        .setVisible(false)
      images.push(image)
      companions.push(image)
    }
  }
  let next = 0
  return {
    begin() {
      next = 0
    },
    draw(
      x: number,
      y: number,
      frame: number,
      scale: number,
      flipX = false,
      alpha = 1
    ) {
      const image = images[next++]
      if (!image?.active) return
      image
        .setPosition(Math.round(x / 2) * 2, Math.round(y / 2) * 2)
        .setFrame(getFlameFrameName(frame))
        .setScale(scale)
        .setFlipX(flipX)
        .setAlpha(alpha)
        .setVisible(true)
    },
    end() {
      for (; next < images.length; next++) images[next]?.setVisible(false)
    }
  }
}

/** Vertical fire streak on a 2 px grid: dark red edges, red-orange, yellow core. */
function drawPixelStreak(
  graphics: GameObjects.Graphics,
  x: number,
  tail: number,
  head: number
) {
  const left = Math.round(x / 2) * 2
  const top = Math.round(tail / 2) * 2
  const length = Math.round(head / 2) * 2 - top
  if (length < 2) return
  graphics.fillStyle(OUTLINE, 1)
  graphics.fillRect(left - 3, top, 6, length)
  graphics.fillStyle(RED_ORANGE, 1)
  graphics.fillRect(left - 2, top + 2, 4, length - 2)
  if (length > 4) {
    graphics.fillStyle(YELLOW, 1)
    graphics.fillRect(left - 1, top + 4, 2, length - 4)
  }
  // Loose pixel trailing above the streak, like the sprite's flying embers.
  graphics.fillStyle(RED_ORANGE, 1)
  graphics.fillRect(left - 1, top - 6, 2, 2)
}

/** Flattened blob whose radius follows `contour`, snapped to 2 px for a pixel-art edge. */
function getPatchOutline(
  x: number,
  y: number,
  width: number,
  contour: readonly number[]
) {
  return contour.map((reach, index) => {
    const angle = (index / contour.length) * Math.PI * 2
    const radius = (width / 2) * reach
    return new Phaser.Math.Vector2(
      x + Math.round((Math.cos(angle) * radius) / 2) * 2,
      y +
        Math.round(
          (Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO) / 2
        ) *
          2
    )
  })
}

/** Burning ground patch in the ember palette: dark rim, warm layers, flickering yellow core. */
function drawFirePatch(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  width: number,
  contour: readonly number[],
  flicker: number,
  alpha: number
) {
  if (alpha <= 0 || width <= 0) return
  const layers = [
    { color: OUTLINE, scale: 1 },
    { color: RED_ORANGE, scale: 0.8 },
    { color: SALMON, scale: 0.55 },
    { color: YELLOW, scale: 0.3 + 0.06 * flicker }
  ]
  for (const layer of layers) {
    graphics.fillStyle(layer.color, alpha)
    graphics.fillPoints(
      getPatchOutline(x, y, width * layer.scale, contour),
      true
    )
  }
}

export const searingShotAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  flip,
  delay = 0,
  data
}) => {
  if (!isBoardCell(positionX, positionY)) return

  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const casterAnchors = getPokemonAnchors(casterSprite, { x: cellX, y: cellY })
  const pillarHeight = Math.max(70, (casterAnchors.y - casterAnchors.top) * 1.3)
  const bounds = getBoardBounds(flip)

  const companions: { destroy(): unknown }[] = []
  const hasFireFrames = scene.textures.get("abilities").has(FIRE_SPARK_FRAME)
  /** The sprite's spawn spark, anchored on a ground point like the flames. */
  const createSparkImage = () => {
    if (!hasFireFrames) return undefined
    const image = scene.add
      .image(0, 0, "abilities", FIRE_SPARK_FRAME)
      .setOrigin(0.5, FLAME_ORIGIN_Y)
      .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
      .setVisible(false)
    companions.push(image)
    return image
  }
  const drawSpark = (
    image: GameObjects.Image | undefined,
    base: Point,
    age: number
  ) => {
    if (!image?.active) return
    if (age < 0 || age >= SPARK_DURATION) {
      image.setVisible(false)
      return
    }
    image
      .setPosition(Math.round(base.x / 2) * 2, Math.round(base.y / 2) * 2)
      .setScale(
        1.5 + 0.75 * Phaser.Math.Easing.Quadratic.Out(age / SPARK_DURATION)
      )
      .setAlpha(clamp01((SPARK_DURATION - age) / SPARK_FADE))
      .setVisible(true)
  }
  const casterSpark = createSparkImage()

  // 1) Ignition: flames rising from the feet into a column.
  const pillar = Array.from({ length: PILLAR_TONGUES }, (_, index) => {
    const offsetX = random(-1, 1)
    return {
      start:
        index < 8
          ? random(0, 50)
          : (index / PILLAR_TONGUES) * PILLAR_SPAWN_END + random(0, 30),
      life: random(220, 300),
      offsetX,
      from: random(0, 0.2),
      to: random(0.5, 1),
      flipX: Math.random() < 0.5,
      front: index % 2 === 0 && Math.abs(offsetX) > 0.4
    }
  }).map((tongue) => ({
    ...tongue,
    // Big flames stay low and small ones reach the top: a tapering column.
    scale: tongue.to < 0.65 ? 2.5 : tongue.to < 0.85 ? 2 : 1.5
  }))
  const pillarBase = Array.from({ length: 6 }, (_, index) => ({
    offsetX: (index % 2 === 0 ? -1 : 1) * random(14, 26),
    offsetY: random(-2, 4),
    loopOffset: random(0, FLAME_LOOP_FRAMES),
    flipX: index % 2 === 0
  }))

  // A few dark wisps of smoke well above the flames.
  const pillarSmoke = Array.from({ length: SMOKE_PUFFS }, () => ({
    offsetX: random(-14, 14),
    start: random(80, 200),
    life: random(320, 420),
    from: random(1.35, 1.5),
    rise: random(0.2, 0.35),
    radius: random(8, 11),
    phase: random(0, Math.PI * 2)
  }))

  // 2) Wave: a flattened ring of flames spreading from the caster.
  const wave = Array.from({ length: WAVE_TONGUES }, (_, index) => ({
    angle: (index / WAVE_TONGUES) * Math.PI * 2 + random(-0.08, 0.08),
    reach: random(0.94, 1.04),
    lag: random(0, 0.12),
    flipX: Math.random() < 0.5
  }))

  // 3) Contact on each authoritative victim, timed by its cell distance.
  const victims = getImpactCells(data).map((cell) => {
    const [x, y] = transformEntityCoordinates(cell.x, cell.y, flip)
    const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const distance = Math.hypot(cell.x - positionX, cell.y - positionY)
    return {
      sprite,
      fallback: { x, y },
      contact: CONTACT_BASE + distance * CONTACT_PER_CELL,
      tint: addPokemonTintOverlay(scene, sprite, BURN_TINT),
      spark: createSparkImage(),
      burst: Array.from({ length: 5 }, (_, index) => ({
        angle: (index / 5) * Math.PI * 2 + random(-0.3, 0.3),
        reach: random(14, 20),
        start: random(0, 30),
        rise: random(2, 5),
        flipX: Math.random() < 0.5
      })),
      // Kept on the sides of the body so the victim stays readable.
      gerbe: Array.from({ length: 3 }, (_, index) => ({
        start: random(20, 120),
        offsetX: (index % 2 === 0 ? -1 : 1) * random(10, 16),
        rise: random(0.4, 0.8),
        flipX: Math.random() < 0.5
      }))
    }
  })

  // 4) Burning patches over the area, lit as the wave passes.
  const patches = getAreaCells(positionX, positionY).map((cell) => {
    const [x, y] = transformEntityCoordinates(cell.x, cell.y, flip)
    const start = CONTACT_BASE + cell.distance * CONTACT_PER_CELL - 30
    return {
      x: x + random(-0.2, 0.2) * CELL_WIDTH,
      y: y + 12 + random(-0.08, 0.08) * CELL_HEIGHT,
      start,
      end: random(920, SEARING_SHOT_DURATION - 20),
      width: random(30, 40),
      contour: Array.from({ length: PATCH_CONTOUR_POINTS }, () =>
        random(0.7, 1.15)
      ),
      phase: random(0, Math.PI * 2),
      flames: Array.from({ length: 2 }, (_, index) => ({
        offsetX: (index === 0 ? -1 : 1) * random(4, 10),
        loopOffset: random(0, FLAME_LOOP_FRAMES),
        flipX: index === 0
      })),
      ember: {
        start: random(start + 100, 700),
        offsetX: random(-10, 10),
        rise: random(26, 38),
        drift: random(-8, 8)
      }
    }
  })

  const casterTint = addPokemonTintOverlay(scene, casterSprite, CASTER_GLOW)
  if (casterTint) companions.push(casterTint)
  for (const victim of victims) if (victim.tint) companions.push(victim.tint)

  // Front flames sit under the front graphics (streaks, embers); back flames
  // are created after the graphics so they cover the smoke.
  const frontFlames = createFlamePool(
    scene,
    DEPTH.HIT_FX_ABOVE_POKEMON,
    PILLAR_TONGUES + victims.length * 10,
    companions
  )
  const [front, back, ground] = addProceduralEffect(scene, {
    depths: [
      DEPTH.HIT_FX_ABOVE_POKEMON,
      DEPTH.HIT_FX_BELOW_POKEMON,
      DEPTH.ABILITY_GROUND_LEVEL
    ],
    duration: SEARING_SHOT_DURATION,
    delay,
    companions,
    onUpdate: (elapsed) => {
      const caster = getPokemonAnchors(casterSprite, { x: cellX, y: cellY })
      frontFlames.begin()
      backFlames.begin()
      drawPatches(elapsed)
      drawWave(elapsed, caster)
      drawPillar(elapsed, caster)
      for (const victim of victims) drawContact(elapsed, victim)
      frontFlames.end()
      backFlames.end()
    }
  })
  const backFlames = createFlamePool(
    scene,
    DEPTH.HIT_FX_BELOW_POKEMON,
    PILLAR_TONGUES + 6 + WAVE_TONGUES + patches.length * 2 + victims.length * 5,
    companions
  )

  const drawPillar = (elapsed: number, caster: Point) => {
    syncPokemonTintOverlay(
      casterTint,
      casterSprite?.sprite,
      0.6 *
        clamp01(elapsed / PILLAR_TINT_PEAK) *
        clamp01(
          (PILLAR_TINT_END - elapsed) / (PILLAR_TINT_END - PILLAR_TINT_HOLD)
        )
    )

    drawSpark(casterSpark, caster, elapsed)

    for (const smoke of pillarSmoke) {
      const age = (elapsed - smoke.start) / smoke.life
      if (age < 0 || age >= 1) continue
      // Shrinks out rather than fading, so it never turns into a brown veil.
      const radius = smoke.radius * Math.sin(Math.PI * (0.15 + 0.85 * age))
      drawSmokeCloud(
        back,
        caster.x + smoke.offsetX * (1 - 0.3 * age),
        caster.y - (smoke.from + smoke.rise * age) * pillarHeight,
        radius,
        radius * 0.8,
        interpolateColor(SMOKE_LIGHT, SMOKE_DARK, age),
        0.9 * clamp01((1 - age) * 5),
        smoke.phase + age * 2
      )
    }

    // Flames at the feet burn on, then die out through the last frames.
    const baseAge = elapsed / PILLAR_BASE_END
    if (baseAge < 1) {
      for (const flame of pillarBase) {
        drawFlame(
          backFlames,
          caster.x + flame.offsetX,
          caster.y + flame.offsetY,
          baseAge < 0.75
            ? getLoopFrame(elapsed, flame.loopOffset)
            : baseAge < 0.88
              ? 6
              : 7,
          2.5,
          flame.flipX
        )
      }
    }

    for (const tongue of pillar) {
      const age = (elapsed - tongue.start) / tongue.life
      if (age < 0 || age >= 1) continue
      const height = Phaser.Math.Linear(
        tongue.from,
        tongue.to,
        Phaser.Math.Easing.Quadratic.Out(age)
      )
      drawFlame(
        tongue.front ? frontFlames : backFlames,
        caster.x + tongue.offsetX * PILLAR_HALF_WIDTH * (1 - 0.5 * height),
        caster.y + 4 - height * pillarHeight,
        getLifeFrame(age),
        tongue.scale,
        tongue.flipX,
        tongue.front ? 0.85 : 1
      )
    }
  }

  const drawFlame = (
    pool: ReturnType<typeof createFlamePool>,
    x: number,
    y: number,
    frame: number,
    scale: number,
    flipX: boolean,
    alpha = 1
  ) => pool.draw(x, y, frame, scale, flipX, alpha)

  const drawWave = (elapsed: number, caster: Point) => {
    const progress = clamp01((elapsed - WAVE_START) / WAVE_DURATION)
    if (elapsed < WAVE_START || progress >= 1) return
    const radius =
      WAVE_RADIUS * (0.12 + 0.88 * Phaser.Math.Easing.Quadratic.Out(progress))
    // Each flame flares up and dies out as the ring passes.
    for (const tongue of wave) {
      const x = caster.x + Math.cos(tongue.angle) * radius * tongue.reach
      const y =
        caster.y +
        Math.sin(tongue.angle) *
          radius *
          tongue.reach *
          GROUND_EFFECT_HEIGHT_RATIO
      if (!bounds.contains(x, y)) continue
      const age = clamp01((progress - tongue.lag) / (1 - tongue.lag))
      if (progress < tongue.lag) continue
      drawFlame(backFlames, x, y, getLifeFrame(age), 1.5, tongue.flipX)
    }
  }

  const drawContact = (elapsed: number, victim: (typeof victims)[number]) => {
    const age = elapsed - victim.contact
    syncPokemonTintOverlay(
      victim.tint,
      victim.sprite?.sprite,
      0.5 *
        clamp01(age / TINT_RISE) *
        clamp01((TINT_END - age) / (TINT_END - TINT_RISE))
    )
    if (age < -STREAK_FALL || age >= EXPLOSION_DURATION + GERBE_LIFETIME) return
    const target = getPokemonAnchors(victim.sprite, victim.fallback)

    // A fire streak falling from the sky onto the victim's shadow.
    if (age < STREAK_HOLD + STREAK_SHRINK) {
      const head =
        age < 0
          ? Phaser.Math.Linear(
              target.y - STREAK_HEIGHT,
              target.y,
              Phaser.Math.Easing.Quadratic.In(1 + age / STREAK_FALL)
            )
          : target.y
      const shrink = clamp01((age - STREAK_HOLD) / STREAK_SHRINK)
      const tail =
        age < 0
          ? head - STREAK_LENGTH
          : Phaser.Math.Linear(target.y - STREAK_LENGTH * 1.6, target.y, shrink)
      drawPixelStreak(front, target.x, tail, head)
    }
    drawSpark(victim.spark, target, age)
    if (age < 0) return

    // Burst: a few flames thrown around the shadow, living through their frames.
    for (const flame of victim.burst) {
      const flameAge = (age - flame.start) / (EXPLOSION_DURATION - flame.start)
      if (flameAge < 0 || flameAge >= 1) continue
      const spread = Phaser.Math.Easing.Cubic.Out(flameAge)
      drawFlame(
        Math.sin(flame.angle) > 0 ? frontFlames : backFlames,
        target.x + Math.cos(flame.angle) * flame.reach * spread,
        target.y +
          Math.sin(flame.angle) * flame.reach * 0.5 * spread -
          flame.rise * flameAge,
        getLifeFrame(flameAge),
        1.5,
        flame.flipX
      )
    }

    for (const flame of victim.gerbe) {
      const flameAge = (age - flame.start) / GERBE_LIFETIME
      if (flameAge < 0 || flameAge >= 1) continue
      drawFlame(
        frontFlames,
        target.x + flame.offsetX,
        Phaser.Math.Linear(
          target.y,
          target.center,
          flame.rise * Phaser.Math.Easing.Quadratic.Out(flameAge)
        ),
        getLifeFrame(flameAge),
        1.5,
        flame.flipX
      )
    }
  }

  const drawPatches = (elapsed: number) => {
    for (const patch of patches) {
      const age = elapsed - patch.start
      if (age < 0 || elapsed >= patch.end) continue
      // Patches shrink while staying opaque: a slow alpha fade reads as a brown stain.
      const remaining = clamp01((patch.end - elapsed) / PATCH_FADE)
      const fade = clamp01(remaining * 3)
      const grow = Phaser.Math.Easing.Back.Out(clamp01(age / 90))
      drawFirePatch(
        ground,
        patch.x,
        patch.y,
        patch.width * grow * (0.3 + 0.7 * remaining),
        patch.contour,
        Math.sin(elapsed / 45 + patch.phase),
        fade
      )

      // Small flames: spark, burn on, then die out with the patch.
      for (const flame of patch.flames) {
        const frame =
          age < 70
            ? Math.floor(age / 35)
            : remaining < 0.25
              ? 7
              : remaining < 0.5
                ? 6
                : getLoopFrame(elapsed, flame.loopOffset)
        drawFlame(
          backFlames,
          patch.x + flame.offsetX,
          patch.y,
          frame,
          1.5,
          flame.flipX
        )
      }

      const emberAge = (elapsed - patch.ember.start) / 360
      if (emberAge >= 0 && emberAge < 1) {
        front.fillStyle(
          interpolateColor(YELLOW, RED_ORANGE, emberAge),
          (1 - emberAge * emberAge) * fade
        )
        front.fillRect(
          Math.round(
            (patch.x + patch.ember.offsetX + patch.ember.drift * emberAge) / 2
          ) *
            2 -
            2,
          Math.round((patch.y - 8 - patch.ember.rise * emberAge) / 2) * 2 - 2,
          4,
          4
        )
      }
    }
  }
}
