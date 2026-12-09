import Phaser, { type GameObjects } from "phaser"
import { ArceusFormPerSynergy } from "../../../../../config/game/pokemons"
import { SYNERGY_COLORS } from "../../../../../config/game/synergies"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Pkm, PkmByIndex } from "../../../../../types/enum/Pokemon"
import type { Synergy } from "../../../../../types/enum/Synergy"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  drawFourPointStar,
  drawSmokeCloud,
  GROUND_EFFECT_HEIGHT_RATIO,
  getShadowWorldCenter,
  getSpriteVerticalAnchors,
  interpolateColor,
  isBoardCell
} from "./helpers"

const { Clamp, FloatBetween } = Phaser.Math
const { CubicBezier } = Phaser.Math.Interpolation

const CROWN_END = 320
const ORB_GROW = 220
const ORB_FADE_START = 900
const ORB_FADE_END = 1050
const SIGIL_START = 60
const SIGIL_END = 420
const FLASH_START = 200
const FLASH_END = 380
const COMET_COUNT = 7
const COMET_FIRST_LAUNCH = 100
const COMET_INTERVAL = 85
const FINAL_SALVO = 3
const FINAL_IMPACT = 900
const FINAL_TRAVEL = 320
/** A comet's tail keeps sliding for this fraction of its travel after the head lands. */
const COMET_TAIL = 0.3
const SPLASH = 260
const BURST = 350
const MIST_START = 950
const DURATION = 1650
const GOLD = 0xffd84a
const SPARKLE_GOLD = 0xffe9a0

type JudgementPalette = {
  /** Light inner color for cores, the orb and spike centers. */
  core: number
  /** Saturated body color for glows, trails and spike edges. */
  glow: number
  /** Color of the lingering cloud at the target. */
  mist: number
  /** Opaque dust instead of a luminous mist. */
  dust?: boolean
}

/** One palette per displayed Arceus form, as Arceus's first type selects it. */
const PALETTES: Partial<Record<Pkm, JudgementPalette>> = {
  [Pkm.ARCEUS]: { core: 0xfff6d8, glow: 0xf2d36b, mist: 0xf5efd8 },
  [Pkm.ARCEUS_BUG]: { core: 0xe4f890, glow: 0x9cc21a, mist: 0xc6dd7a },
  [Pkm.ARCEUS_DARK]: {
    // Near-black body; the dim violet core is added light, so it stays visible on dark maps.
    core: 0x8a6aa8,
    glow: 0x18101f,
    mist: 0x1e1626,
    dust: true
  },
  [Pkm.ARCEUS_DRAGON]: { core: 0xb4bcff, glow: 0x4a4ae0, mist: 0x8a86d8 },
  [Pkm.ARCEUS_ELECTRIC]: { core: 0xfff59a, glow: 0xf5c800, mist: 0xfff0a0 },
  [Pkm.ARCEUS_FIGHTING]: {
    core: 0xffb08a,
    glow: 0xd8401c,
    mist: 0xc87a5a,
    dust: true
  },
  [Pkm.ARCEUS_FIRE]: { core: 0xffd080, glow: 0xff6a10, mist: 0xf08a3a },
  [Pkm.ARCEUS_FLYING]: { core: 0xe4f6ff, glow: 0x6cbcf0, mist: 0xd0ecff },
  [Pkm.ARCEUS_GHOST]: { core: 0xd8b8ff, glow: 0x6a48b8, mist: 0x5a4a8a },
  [Pkm.ARCEUS_GRASS]: { core: 0xd0ff90, glow: 0x3cc21a, mist: 0x8ae070 },
  [Pkm.ARCEUS_GROUND]: {
    core: 0xffe09a,
    glow: 0xd09030,
    mist: 0xb08a58,
    dust: true
  },
  [Pkm.ARCEUS_ICE]: { core: 0xeefcff, glow: 0x6ad0f0, mist: 0xd8f4ff },
  [Pkm.ARCEUS_POISON]: { core: 0xeeb0ff, glow: 0x9a3cc8, mist: 0xa070c0 },
  [Pkm.ARCEUS_PSYCHIC]: { core: 0xffc0f0, glow: 0xe03cb8, mist: 0xd070c8 },
  [Pkm.ARCEUS_ROCK]: {
    core: 0xf6eabc,
    glow: 0xb89a50,
    mist: 0xa89870,
    dust: true
  },
  [Pkm.ARCEUS_STEEL]: {
    core: 0xffffff,
    glow: 0x98bce0,
    mist: 0xb8b8c0,
    dust: true
  },
  [Pkm.ARCEUS_WATER]: { core: 0xb4e8ff, glow: 0x2a8af0, mist: 0x8cc8f0 },
  [Pkm.ARCEUS_FAIRY]: { core: 0xffd8ee, glow: 0xff6ab8, mist: 0xffa8d4 }
}
const DEFAULT_PALETTE = PALETTES[Pkm.ARCEUS]!

function hexColor(hex: string) {
  return Phaser.Display.Color.HexStringToColor(hex).color
}

/**
 * Arceus's displayed form follows its first type, so the palette follows the form.
 * A non-Arceus caster (a copied Judgement) uses the form its first type would select.
 */
function getJudgementColors(caster: PokemonSprite | undefined) {
  const types = caster ? (Array.from(caster.pokemon.types) as Synergy[]) : []
  const form = caster ? PkmByIndex[caster.pokemon.index] : undefined
  const typeForm =
    types[0] !== undefined
      ? (ArceusFormPerSynergy as Partial<Record<Synergy, Pkm>>)[types[0]]
      : undefined
  const palette =
    (form !== undefined && form !== Pkm.ARCEUS ? PALETTES[form] : undefined) ??
    (typeForm !== undefined ? PALETTES[typeForm] : undefined) ??
    DEFAULT_PALETTE
  // Comets alternate between all of the caster's types, starting with the form's own color.
  const cometColors = types.length
    ? types.map((type, i) =>
        i === 0 ? palette.glow : hexColor(SYNERGY_COLORS[type])
      )
    : [palette.glow]
  return { palette, cometColors }
}

function spectrumColor(p: number) {
  return Phaser.Display.Color.HSVToRGB(Clamp(p, 0, 1) * 0.83, 0.75, 1)
    .color as number
}

type Point = { x: number; y: number }

type Comet = {
  launch: number
  travel: number
  start: Point
  c1: Point
  c2: Point
  end: Point
  color: number
  width: number
  sparkles: { at: number; dx: number; dy: number }[]
}

function cometPoint(comet: Comet, p: number): Point {
  return {
    x: CubicBezier(p, comet.start.x, comet.c1.x, comet.c2.x, comet.end.x),
    y: CubicBezier(p, comet.start.y, comet.c1.y, comet.c2.y, comet.end.y)
  }
}

/** Accelerating dive: comets leave the orb gently and plunge onto the target. */
function cometEase(u: number) {
  return Clamp(u, 0, 1) ** 1.5
}

function createComet(
  start: Point,
  end: Point,
  launch: number,
  travel: number,
  color: number,
  side: number,
  loop: boolean,
  width: number
): Comet {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const top = Math.min(start.y, end.y)
  // Both controls sit high above the path and swing sideways so the comet sweeps
  // through the sky before diving; a looping comet crosses over to the other side
  // and swings back onto the target.
  const c1 = loop
    ? {
        x: start.x + dx * 0.5 + side * FloatBetween(140, 180),
        y: top - FloatBetween(150, 190)
      }
    : {
        x:
          start.x + dx * FloatBetween(-0.1, 0.3) + side * FloatBetween(60, 130),
        y: top - FloatBetween(90, 150)
      }
  const c2 = loop
    ? {
        x: end.x - side * FloatBetween(120, 160),
        y: top - FloatBetween(110, 150)
      }
    : {
        x: end.x + side * FloatBetween(10, 60),
        y: end.y - FloatBetween(110, 170)
      }
  return {
    launch,
    travel,
    start,
    c1,
    c2,
    end,
    color,
    width,
    sparkles: Array.from({ length: 6 }, (_, i) => ({
      at: 0.12 + i * 0.14 + FloatBetween(-0.04, 0.04),
      dx: FloatBetween(-6, 6),
      dy: FloatBetween(-6, 6)
    }))
  }
}

function drawComet(
  body: GameObjects.Graphics,
  light: GameObjects.Graphics,
  comet: Comet,
  t: number
) {
  const age = t - comet.launch
  if (age < 0) return
  const u = age / comet.travel
  if (u >= 1 + COMET_TAIL) return
  const head = cometEase(u)
  const tail = cometEase(u - COMET_TAIL)
  const core = interpolateColor(comet.color, 0xffffff, 0.6)
  const segments = 12
  let previous = cometPoint(comet, tail)
  for (let i = 1; i <= segments; i++) {
    const f = i / segments
    const point = cometPoint(comet, tail + (head - tail) * f)
    body.lineStyle(
      comet.width * (0.25 + 0.75 * f),
      comet.color,
      0.35 + 0.55 * f
    )
    body.lineBetween(previous.x, previous.y, point.x, point.y)
    light.lineStyle(comet.width * 0.35 * f + 0.5, core, 0.9 * f)
    light.lineBetween(previous.x, previous.y, point.x, point.y)
    previous = point
  }
  // Sparkles shed along the path, twinkling as they drift down.
  for (const sparkle of comet.sparkles) {
    if (head < sparkle.at) continue
    const shedAt = comet.travel * sparkle.at ** (1 / 1.5)
    const life = Clamp((age - shedAt) / 240, 0, 1)
    if (life >= 1) continue
    const p = cometPoint(comet, sparkle.at)
    drawFourPointStar(
      light,
      p.x + sparkle.dx,
      p.y + sparkle.dy + 10 * life,
      3.5 * (1 - life * 0.5),
      SPARKLE_GOLD,
      1 - life
    )
  }
  if (u < 1) {
    light
      .fillStyle(0xffffff, 1)
      .fillCircle(previous.x, previous.y, comet.width * 0.45)
    drawFourPointStar(
      light,
      previous.x,
      previous.y,
      comet.width * 1.3,
      core,
      0.9
    )
  }
}

/** Tapered light spike rising from a ground point; angle 0 points straight up. */
function drawSpike(
  body: GameObjects.Graphics,
  light: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  palette: JudgementPalette,
  alpha: number
) {
  if (alpha <= 0 || length <= 0) return
  const ax = Math.sin(angle)
  const ay = -Math.cos(angle)
  const nx = -ay
  const ny = ax
  const tip = new Phaser.Math.Vector2(x + ax * length, y + ay * length)
  body.fillStyle(palette.glow, alpha)
  body.fillPoints(
    [
      new Phaser.Math.Vector2(x + (nx * width) / 2, y + (ny * width) / 2),
      tip,
      new Phaser.Math.Vector2(x - (nx * width) / 2, y - (ny * width) / 2)
    ],
    true
  )
  light.fillStyle(palette.core, alpha * 0.9)
  light.fillPoints(
    [
      new Phaser.Math.Vector2(x + (nx * width) / 5, y + (ny * width) / 5),
      new Phaser.Math.Vector2(x + ax * length * 0.85, y + ay * length * 0.85),
      new Phaser.Math.Vector2(x - (nx * width) / 5, y - (ny * width) / 5)
    ],
    true
  )
}

function findSprite(sprites: PokemonSprite[], x: number, y: number) {
  if (!isBoardCell(x, y)) return undefined
  return sprites.find(
    (sprite) =>
      sprite.active && sprite.positionX === x && sprite.positionY === y
  )
}

/**
 * Judgement: a type-colored orb forms above Arceus, rains arcing comets on the target
 * and ends with a fan of light spikes and a cloud of the form's material.
 */
export const judgementAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return
  const caster = findSprite(pokemonsOnBoard, positionX, positionY)
  const { palette, cometColors } = getJudgementColors(caster)

  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const casterAnchors = getSpriteVerticalAnchors(caster?.sprite)
  const orb = {
    x: casterAnchors?.x ?? casterX,
    y: (casterAnchors?.top ?? casterY - 60) - 14
  }

  const hasTarget = isBoardCell(targetX, targetY)
  const targetSprite = hasTarget
    ? findSprite(pokemonsOnBoard, targetX, targetY)
    : undefined
  const [targetCellX, targetCellY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [0, 0]
  const ground = targetSprite?.shadow?.active
    ? getShadowWorldCenter(targetSprite.shadow)
    : { x: targetCellX, y: targetCellY }
  const targetAnchors = getSpriteVerticalAnchors(targetSprite?.sprite)
  const body = { x: ground.x, y: targetAnchors?.center ?? ground.y - 24 }

  const comets: Comet[] = []
  const splashes: { x: number; y: number; at: number; angles: number[] }[] = []
  if (hasTarget) {
    for (let i = 0; i < COMET_COUNT; i++) {
      const loop = i % 3 === 2
      // The first comet dives straight in so contact stays close to the immediate damage.
      const travel = i === 0 ? 200 : (loop ? 380 : 260) + FloatBetween(0, 50)
      const end = {
        x: ground.x + FloatBetween(-12, 12),
        y: ground.y + FloatBetween(-5, 5)
      }
      const launch = COMET_FIRST_LAUNCH + i * COMET_INTERVAL
      comets.push(
        createComet(
          orb,
          end,
          launch,
          travel,
          cometColors[i % cometColors.length],
          i % 2 ? 1 : -1,
          loop,
          7
        )
      )
      splashes.push({
        x: end.x,
        y: end.y,
        at: launch + travel,
        angles: Array.from({ length: 4 }, () => FloatBetween(-0.9, 0.9))
      })
    }
    // Final salvo: wider comets converging together for the closing burst.
    for (let i = 0; i < FINAL_SALVO; i++) {
      comets.push(
        createComet(
          orb,
          ground,
          FINAL_IMPACT - FINAL_TRAVEL - i * 40,
          FINAL_TRAVEL + i * 40,
          palette.glow,
          i % 2 ? 1 : -1,
          false,
          9
        )
      )
    }
  }

  const fan = Array.from({ length: 7 }, (_, i) => {
    const angle = Phaser.Math.DegToRad(-66 + i * 22 + FloatBetween(-6, 6))
    return {
      angle,
      length: 42 + 34 * (Math.abs(angle) / Phaser.Math.DegToRad(66)),
      width: 8 + FloatBetween(-1, 2)
    }
  })
  const crown = Array.from({ length: 16 }, (_, i) => ({
    angle: (i / 16) * Math.PI * 2 + FloatBetween(-0.12, 0.12),
    reach: FloatBetween(0.75, 1.15),
    color: spectrumColor(i / 15)
  }))
  const puffs = Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * Math.PI * 2 + FloatBetween(-0.3, 0.3)
    return {
      dx: Math.cos(angle),
      dy: Math.sin(angle) * GROUND_EFFECT_HEIGHT_RATIO,
      reach: FloatBetween(22, 36),
      size: FloatBetween(14, 19),
      delay: FloatBetween(0, 120),
      phase: FloatBetween(0, Math.PI * 2)
    }
  })

  // Air layer above the Pokemon (orb, comets, spikes); the cloud stays below them
  // so the target remains readable while it dissipates. The air layer owns both.
  const effect = scene.add.container(0, 0).setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  const groundLayer = scene.add
    .container(0, 0)
    .setDepth(DEPTH.ABILITY_BELOW_POKEMON)
  scene.abilitiesVfxGroup?.add(effect)
  const mist = scene.add.graphics()
  groundLayer.add(mist)
  const bodyGraphics = scene.add.graphics()
  const light = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD)
  const flash = scene.add.graphics()
  effect.add([bodyGraphics, light, flash])

  const drawOrb = (t: number) => {
    const grow = Clamp(t / ORB_GROW, 0, 1)
    const fade =
      1 - Clamp((t - ORB_FADE_START) / (ORB_FADE_END - ORB_FADE_START), 0, 1)
    const alpha = grow * fade
    if (alpha <= 0) return
    const pulse = 1 + 0.12 * Math.sin(t / 45)
    const r = 9 * Phaser.Math.Easing.Back.Out(grow) * pulse * (0.5 + 0.5 * fade)
    bodyGraphics
      .fillStyle(palette.glow, 0.35 * alpha)
      .fillCircle(orb.x, orb.y, r * 2)
    bodyGraphics
      .fillStyle(palette.glow, 0.8 * alpha)
      .fillCircle(orb.x, orb.y, r * 1.3)
    light.fillStyle(palette.core, alpha).fillCircle(orb.x, orb.y, r)
    light.fillStyle(0xffffff, alpha).fillCircle(orb.x, orb.y, r * 0.55)
    // Short glints flicker around the orb while it fires.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + t / 160
      const inner = r * 1.4
      const outer = r * (2.1 + 0.4 * Math.sin(t / 60 + i * 2))
      light.lineStyle(1.5, palette.core, 0.7 * alpha)
      light.lineBetween(
        orb.x + Math.cos(a) * inner,
        orb.y + Math.sin(a) * inner,
        orb.x + Math.cos(a) * outer,
        orb.y + Math.sin(a) * outer
      )
    }
  }

  const drawSigil = (t: number) => {
    const p = Clamp((t - SIGIL_START) / (SIGIL_END - SIGIL_START), 0, 1)
    if (p <= 0 || p >= 1) return
    const alpha = Math.sin(Math.PI * p)
    const radius = 32 - 18 * Phaser.Math.Easing.Cubic.In(p)
    bodyGraphics.lineStyle(2.5, GOLD, alpha)
    bodyGraphics.strokeCircle(orb.x, orb.y, radius)
    bodyGraphics.lineStyle(1, GOLD, 0.6 * alpha)
    bodyGraphics.strokeCircle(orb.x, orb.y, radius + 5)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - p * 1.2
      bodyGraphics.lineStyle(1.5, GOLD, alpha)
      bodyGraphics.lineBetween(
        orb.x + Math.cos(a) * (radius + 7),
        orb.y + Math.sin(a) * (radius + 7),
        orb.x + Math.cos(a) * (radius + 13),
        orb.y + Math.sin(a) * (radius + 13)
      )
    }
  }

  const drawCrown = (t: number) => {
    const p = Clamp(t / CROWN_END, 0, 1)
    if (p >= 1) return
    const alpha = 1 - p ** 2
    const spread = Phaser.Math.Easing.Cubic.Out(p)
    for (const ray of crown) {
      const inner = (8 + 26 * spread) * ray.reach
      const outer = (16 + 34 * spread) * ray.reach
      const cos = Math.cos(ray.angle)
      const sin = Math.sin(ray.angle)
      bodyGraphics.lineStyle(2, ray.color, alpha)
      bodyGraphics.lineBetween(
        orb.x + cos * inner,
        orb.y + sin * inner,
        orb.x + cos * outer,
        orb.y + sin * outer
      )
      drawFourPointStar(
        light,
        orb.x + cos * (outer + 5),
        orb.y + sin * (outer + 5),
        2.5,
        ray.color,
        alpha
      )
    }
  }

  const drawLaunchFlash = (t: number) => {
    const p = Clamp((t - FLASH_START) / (FLASH_END - FLASH_START), 0, 1)
    if (p <= 0 || p >= 1) return
    const alpha = Math.sin(Math.PI * p)
    drawFourPointStar(flash, orb.x, orb.y, 18 + 16 * p, 0xffffff, 0.85 * alpha)
    drawFourPointStar(flash, orb.x, orb.y, 8 + 6 * p, palette.core, alpha)
  }

  const drawSplashes = (t: number) => {
    for (const splash of splashes) {
      const p = (t - splash.at) / SPLASH
      if (p < 0 || p >= 1) continue
      const rise = Clamp(p / 0.25, 0, 1)
      const alpha = 1 - Clamp((p - 0.3) / 0.7, 0, 1)
      for (const [i, angle] of splash.angles.entries()) {
        drawSpike(
          bodyGraphics,
          light,
          splash.x + (i - 1.5) * 3,
          splash.y,
          angle,
          (12 + i * 3) * rise,
          4,
          palette,
          alpha
        )
      }
      const ring = 6 + 14 * Phaser.Math.Easing.Cubic.Out(p)
      bodyGraphics.lineStyle(2, palette.glow, 0.8 * alpha)
      bodyGraphics.strokeEllipse(
        splash.x,
        splash.y,
        ring * 2,
        ring * 2 * GROUND_EFFECT_HEIGHT_RATIO
      )
    }
  }

  const drawFinalBurst = (t: number) => {
    const p = (t - FINAL_IMPACT) / BURST
    if (!hasTarget || p < 0 || p >= 1) return
    const rise = Phaser.Math.Easing.Cubic.Out(Clamp(p / 0.25, 0, 1))
    const thin = 1 - Clamp((p - 0.5) / 0.5, 0, 1)
    for (const spike of fan) {
      drawSpike(
        bodyGraphics,
        light,
        ground.x,
        ground.y,
        spike.angle,
        spike.length * rise,
        spike.width * (0.3 + 0.7 * thin),
        palette,
        thin
      )
    }
    const ring = 10 + 38 * Phaser.Math.Easing.Cubic.Out(p)
    bodyGraphics.lineStyle(3, palette.glow, 1 - p)
    bodyGraphics.strokeEllipse(
      ground.x,
      ground.y,
      ring * 2,
      ring * 2 * GROUND_EFFECT_HEIGHT_RATIO
    )
    const fp = Clamp(p / 0.55, 0, 1)
    if (fp < 1) {
      const alpha = Math.sin(Math.PI * fp)
      drawFourPointStar(
        flash,
        body.x,
        body.y,
        22 + 22 * fp,
        0xffffff,
        0.8 * alpha
      )
      drawFourPointStar(flash, body.x, body.y, 10 + 8 * fp, palette.core, alpha)
    }
  }

  const drawMist = (t: number) => {
    if (!hasTarget) return
    for (const puff of puffs) {
      const age = t - MIST_START - puff.delay
      const span = DURATION - MIST_START - puff.delay
      if (age < 0 || age >= span) continue
      const p = age / span
      const spread = Phaser.Math.Easing.Quadratic.Out(p)
      const alpha =
        Clamp(age / 80, 0, 1) * (1 - p) * (palette.dust ? 0.8 : 0.62)
      const size = puff.size * (1 + 0.8 * spread)
      drawSmokeCloud(
        mist,
        ground.x + puff.dx * puff.reach * spread,
        ground.y + puff.dy * puff.reach * spread - 4 - 6 * p,
        size,
        size * 0.6,
        palette.mist,
        alpha,
        puff.phase + p * 2
      )
    }
  }

  const tween = scene.tweens.addCounter({
    from: 0,
    to: DURATION,
    duration: DURATION,
    delay: Math.max(0, delay),
    onUpdate: (counter) => {
      if (!effect.active) return
      const t = counter.getValue() ?? 0
      mist.clear()
      bodyGraphics.clear()
      light.clear()
      flash.clear()
      drawMist(t)
      drawCrown(t)
      drawSigil(t)
      drawOrb(t)
      for (const comet of comets) drawComet(bodyGraphics, light, comet, t)
      drawSplashes(t)
      drawFinalBurst(t)
      drawLaunchFlash(t)
    },
    onComplete: () => effect.destroy()
  })
  effect.once(Phaser.GameObjects.Events.DESTROY, () => {
    tween.stop()
    groundLayer.destroy()
  })
}
