import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { MemoryDiscs, SynergyGivenByItem } from "../../../../../types/enum/Item"
import { Pkm, PkmByIndex } from "../../../../../types/enum/Pokemon"
import { Synergy } from "../../../../../types/enum/Synergy"
import { isIn } from "../../../../../utils/array"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"
import { getTypePalette, type TypePalette } from "./type-palettes"

const { FloatBetween } = Phaser.Math

// Timeline in ms from the cast; damage is applied at the cast.
const DURATION = 830
const CLAW_GROW = 120
const CLAW_FADE = [300, 380]
/** Front sweep, then back sweep; each victim is slashed as its sweep passes it. */
const ARC_STARTS = [110, 140]
const ARC_TRAVEL = 240
/** Angle covered by each sweep, centered on the front or back of the caster. */
const ARC_SWEEP = 4.6
/** Crescents widen from the caster's body to just short of the adjacent cells. */
const ARC_RADIUS = [36, 88]
const ARC_GROW = 0.2
const ARC_THIN_START = 0.85
const CASTER_SPARK_COUNT = 6
const CASTER_SPARK_LIFE = 200
const TINT_PEAK = 60
const TINT_END = 280
const TINT_ALPHA = 0.5
const SLASH_GAP = 45
const SLASH_REVEAL = 70
const SLASH_HOLD = 140
const SLASH_THIN_END = 380
const SLASH_FADE_END = 420
const SLASH_WIDTH = 9
const FLASH = 110
const SPARK_COUNT = 8
const SPARK_LIFE = 280
const EMBER_COUNT = 4
const EMBER_START = 120
const EMBER_LIFE = 320

/** Displayed Silvally form to its memory's type. */
const SILVALLY_FORM_TYPES: Partial<Record<Pkm, Synergy>> = {
  [Pkm.SILVALLY_FIGHTING]: Synergy.FIGHTING,
  [Pkm.SILVALLY_FLYING]: Synergy.FLYING,
  [Pkm.SILVALLY_POISON]: Synergy.POISON,
  [Pkm.SILVALLY_GROUND]: Synergy.GROUND,
  [Pkm.SILVALLY_ROCK]: Synergy.ROCK,
  [Pkm.SILVALLY_BUG]: Synergy.BUG,
  [Pkm.SILVALLY_GHOST]: Synergy.GHOST,
  [Pkm.SILVALLY_STEEL]: Synergy.STEEL,
  [Pkm.SILVALLY_FIRE]: Synergy.FIRE,
  [Pkm.SILVALLY_WATER]: Synergy.WATER,
  [Pkm.SILVALLY_GRASS]: Synergy.GRASS,
  [Pkm.SILVALLY_ELECTRIC]: Synergy.ELECTRIC,
  [Pkm.SILVALLY_PSYCHIC]: Synergy.PSYCHIC,
  [Pkm.SILVALLY_ICE]: Synergy.ICE,
  [Pkm.SILVALLY_DRAGON]: Synergy.DRAGON,
  [Pkm.SILVALLY_DARK]: Synergy.DARK,
  [Pkm.SILVALLY_FAIRY]: Synergy.FAIRY
}

/**
 * The held memory sets the color, since it can be swapped after evolution; then the
 * displayed form, then the first type (a copied Multi-Attack), then Normal.
 */
function getMultiAttackPalette(caster: PokemonSprite | undefined) {
  if (!caster) return getTypePalette(undefined)
  const memory = Array.from(caster.pokemon.items ?? []).find((item) =>
    isIn(MemoryDiscs, item)
  )
  if (memory) return getTypePalette(SynergyGivenByItem[memory])
  const formType = SILVALLY_FORM_TYPES[PkmByIndex[caster.pokemon.index]]
  if (formType) return getTypePalette(formType)
  return getTypePalette(Array.from(caster.pokemon.types ?? [])[0])
}

type Point = { x: number; y: number }

type Slash = {
  start: number
  entry: Point
  control: Point
  exit: Point
}

type Spark = {
  start: number
  life: number
  origin: Point
  angle: number
  reach: number
}

type Ember = { start: number; x: number; y: number; sway: number }

function slashPoint(slash: Slash, t: number): Point {
  const u = 1 - t
  return {
    x:
      u * u * slash.entry.x +
      2 * u * t * slash.control.x +
      t * t * slash.exit.x,
    y:
      u * u * slash.entry.y + 2 * u * t * slash.control.y + t * t * slash.exit.y
  }
}

/** A claw mark cut in the sweep's direction, then thinned to a fine line. */
function drawSlash(
  body: GameObjects.Graphics,
  light: GameObjects.Graphics,
  slash: Slash,
  palette: TypePalette,
  t: number
) {
  const age = t - slash.start
  if (age < 0 || age >= SLASH_FADE_END) return
  const head = Phaser.Math.Easing.Cubic.Out(clamp01(age / SLASH_REVEAL))
  const thin = clamp01((age - SLASH_HOLD) / (SLASH_THIN_END - SLASH_HOLD))
  const width = SLASH_WIDTH - (SLASH_WIDTH - 1.5) * thin
  const alpha =
    1 - clamp01((age - SLASH_THIN_END) / (SLASH_FADE_END - SLASH_THIN_END))
  const segments = 14
  let previous = slashPoint(slash, 0)
  for (let i = 1; i <= segments; i++) {
    const f = i / segments
    if (f - 1 / segments > head) break
    const point = slashPoint(slash, Math.min(f, head))
    // Tapered at both ends like a claw stroke.
    const w = width * Math.sin(Math.PI * (f - 0.5 / segments)) ** 0.6
    body.lineStyle(Math.max(1, w), palette.glow, alpha)
    body.lineBetween(previous.x, previous.y, point.x, point.y)
    body.lineStyle(Math.max(1, w * 0.5), palette.core, alpha)
    body.lineBetween(previous.x, previous.y, point.x, point.y)
    if (w > 3) {
      light.lineStyle(w * 0.2, 0xffffff, alpha)
      light.lineBetween(previous.x, previous.y, point.x, point.y)
    }
    previous = point
  }
}

function drawSpark(
  graphics: GameObjects.Graphics,
  spark: Spark,
  palette: TypePalette,
  t: number,
  length: number
) {
  const p = (t - spark.start) / spark.life
  if (p < 0 || p >= 1) return
  const travel = Phaser.Math.Easing.Quadratic.Out(p) * spark.reach
  const cos = Math.cos(spark.angle)
  const sin = Math.sin(spark.angle)
  const drop = 16 * p * p
  const x = spark.origin.x + cos * travel
  const y = spark.origin.y + sin * travel + drop
  const alpha = 1 - clamp01((p - 0.6) / 0.4)
  graphics.lineStyle(3, interpolateColor(palette.core, palette.glow, p), alpha)
  graphics.lineBetween(x, y, x - cos * length, y - sin * length - drop * 0.3)
}

/**
 * Multi-Attack: light gathers on Silvally's front claw while two crescents sweep
 * around it, then two tall claw slashes cut through every adjacent enemy hit, in
 * the colors of the held memory.
 */
export const multiAttackAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  data,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const palette = getMultiAttackPalette(caster)

  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const casterAnchors = getPokemonAnchors(
    caster,
    { x: casterCellX, y: casterCellY },
    60
  )

  // Without a payload (Magic Bounce replays, older events), the aimed target is the hit.
  const cells = Array.isArray(data?.targets)
    ? getImpactCells(data)
    : isBoardCell(targetX, targetY)
      ? [{ x: targetX, y: targetY }]
      : []

  const aim = isBoardCell(targetX, targetY)
    ? { x: targetX, y: targetY }
    : cells[0]
  let dir = { x: 1, y: 0 }
  if (aim) {
    const [ax, ay] = transformEntityCoordinates(aim.x, aim.y, flip)
    const length = Math.hypot(ax - casterCellX, ay - casterCellY)
    if (length > 0) {
      dir = { x: (ax - casterCellX) / length, y: (ay - casterCellY) / length }
    }
  }
  const lowBody =
    casterAnchors.center + (casterAnchors.y - casterAnchors.center) * 0.55
  const claw = {
    x: casterAnchors.x + dir.x * 16,
    y: lowBody + dir.y * 8
  }
  const aimAngle = Math.atan2(dir.y, dir.x)
  const rim = interpolateColor(palette.glow, 0x000000, 0.45)

  // Sweeps start on the aimed side, where the claw glows, and meet on the other.
  const mirror = dir.x < 0 ? -1 : 1
  const arcs = ARC_STARTS.map((start, i) => {
    // One sweep covers the front half, the other the back half in the opposite
    // direction, so together they ring every adjacent cell.
    const side = i % 2 ? -mirror : mirror
    const center = i % 2 ? -Math.PI / 2 : Math.PI / 2
    return {
      start,
      side,
      cx: casterAnchors.x,
      cy: casterAnchors.y - 4,
      from: center - side * (ARC_SWEEP / 2)
    }
  })
  /** When a sweep's head passes the direction of a transformed cell, and which way it turns. */
  const sweepArrival = (x: number, y: number) => {
    const angle = Math.atan2(
      (y - casterCellY) / GROUND_EFFECT_HEIGHT_RATIO,
      x - casterCellX
    )
    const arc = arcs[Math.sin(angle) >= 0 ? 0 : 1]
    let offset = (angle - arc.from) * arc.side
    offset = Phaser.Math.Wrap(offset, 0, Math.PI * 2)
    return {
      at: arc.start + clamp01(offset / ARC_SWEEP) * ARC_TRAVEL,
      side: arc.side
    }
  }
  const casterSparks: Spark[] = Array.from(
    { length: CASTER_SPARK_COUNT },
    (_, i) => ({
      start: 70 + i * 30,
      life: CASTER_SPARK_LIFE,
      origin: claw,
      angle: aimAngle + FloatBetween(-1.3, 1.3),
      reach: FloatBetween(26, 40)
    })
  )

  const slashes: Slash[] = []
  const flashes: { at: number; x: number; y: number }[] = []
  const sparks: Spark[] = []
  const embers: Ember[] = []
  const tints: {
    at: number
    sprite: PokemonSprite
    overlay: GameObjects.Sprite | undefined
  }[] = []
  cells.forEach((cell, index) => {
    const target = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const [cx, cy] = transformEntityCoordinates(cell.x, cell.y, flip)
    const anchors = getPokemonAnchors(target, { x: cx, y: cy }, 50)
    const { at, side } = sweepArrival(cx, cy)
    if (target) {
      tints.push({
        at,
        sprite: target,
        overlay: addPokemonTintOverlay(scene, target, palette.glow)
      })
    }
    const length = Phaser.Math.Clamp(anchors.y - anchors.top + 26, 60, 90)
    const lean = FloatBetween(2, 5) * (index % 2 ? -1 : 1)
    // Cut along the sweep's tangent at the victim, in the way it travels: vertical
    // beside the caster, horizontal in front and behind, diagonal at the corners.
    const radial = Math.atan2(cy - casterCellY, cx - casterCellX)
    const out = { x: Math.cos(radial), y: Math.sin(radial) }
    const along = { x: -out.y * side, y: out.x * side }
    const mid = { x: anchors.x, y: anchors.y + 8 - length / 2 }
    for (let k = 0; k < 2; k++) {
      const shift = (k ? 8 : -8) + FloatBetween(-1.5, 1.5)
      const x = mid.x + out.x * shift
      const y = mid.y + out.y * shift
      const entry = {
        x: x - (along.x * length) / 2 + out.x * lean,
        y: y - (along.y * length) / 2 + out.y * lean
      }
      const exit = {
        x: x + (along.x * length) / 2 - out.x * lean,
        y: y + (along.y * length) / 2 - out.y * lean
      }
      slashes.push({
        start: at + k * SLASH_GAP,
        entry,
        exit,
        // Bowed outward, like the crescent that made it.
        control: { x: x + out.x * 6, y: y + out.y * 6 }
      })
    }
    const center = { x: anchors.x, y: anchors.center }
    flashes.push({ at, ...center })
    for (let i = 0; i < SPARK_COUNT; i++) {
      sparks.push({
        start: at + 20 + FloatBetween(0, 30),
        life: SPARK_LIFE,
        origin: center,
        // Biased upward so most sparks stay clear of the ground.
        angle: (i / SPARK_COUNT) * Math.PI * 2 + FloatBetween(-0.3, 0.3) - 0.4,
        reach: FloatBetween(26, 44)
      })
    }
    for (let i = 0; i < EMBER_COUNT; i++) {
      embers.push({
        start: at + EMBER_START + FloatBetween(0, 40),
        x: anchors.x + FloatBetween(-16, 16),
        y: anchors.center + FloatBetween(-12, 6),
        sway: FloatBetween(0, Math.PI * 2)
      })
    }
  })

  const [back, body, light] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: DURATION,
    delay,
    companions: tints.map((tint) => tint.overlay),
    onUpdate: (t) => {
      drawTints(t)
      drawArcs(t)
      drawClaw(t)
      for (const spark of casterSparks) drawSpark(body, spark, palette, t, 14)
      for (const slash of slashes) drawSlash(body, light, slash, palette, t)
      drawFlashes(t)
      for (const spark of sparks) drawSpark(body, spark, palette, t, 8)
      drawEmbers(t)
    }
  })
  light.setBlendMode(Phaser.BlendModes.ADD)

  /** Crescents swept around the caster; the half behind it draws below the sprite. */
  function drawArcs(t: number) {
    for (const arc of arcs) {
      const p = (t - arc.start) / ARC_TRAVEL
      if (p < 0 || p >= 1) continue
      // Constant angular speed, so each victim's contact time follows its direction.
      const head = arc.from + arc.side * ARC_SWEEP * p
      const span = 2.4 * clamp01(p / 0.35)
      // Full width while it passes the victims, then thinned out.
      const thickness =
        12 * (1 - clamp01((p - ARC_THIN_START) / (1 - ARC_THIN_START)) ** 2)
      const rx =
        ARC_RADIUS[0] +
        (ARC_RADIUS[1] - ARC_RADIUS[0]) *
          Phaser.Math.Easing.Cubic.Out(clamp01(p / ARC_GROW))
      const segments = 16
      const point = (a: number) => ({
        x: arc.cx + Math.cos(a) * rx,
        y: arc.cy + Math.sin(a) * rx * GROUND_EFFECT_HEIGHT_RATIO
      })
      let previous = point(head - arc.side * span)
      for (let i = 1; i <= segments; i++) {
        const f = i / segments
        const angle = head - arc.side * span * (1 - f)
        const current = point(angle)
        const w = Math.max(1, thickness * f ** 0.8)
        const layer = Math.sin(angle) < 0 ? back : body
        // A darker rim keeps pale palettes readable on light grey ground.
        layer.lineStyle(w + 2, rim, 1)
        layer.lineBetween(previous.x, previous.y, current.x, current.y)
        layer.lineStyle(w, palette.glow, 1)
        layer.lineBetween(previous.x, previous.y, current.x, current.y)
        layer.lineStyle(Math.max(1, w * 0.45), palette.core, 1)
        layer.lineBetween(previous.x, previous.y, current.x, current.y)
        previous = current
      }
    }
  }

  /** Brief flash of the memory's color on each victim as it is slashed. */
  function drawTints(t: number) {
    for (const tint of tints) {
      const age = t - tint.at
      const alpha =
        age < TINT_PEAK
          ? clamp01(age / TINT_PEAK)
          : 1 - clamp01((age - TINT_PEAK) / (TINT_END - TINT_PEAK))
      syncPokemonTintOverlay(
        tint.overlay,
        tint.sprite.sprite,
        TINT_ALPHA * alpha * tint.sprite.sprite.alpha
      )
    }
  }

  function drawClaw(t: number) {
    const grow = Phaser.Math.Easing.Back.Out(clamp01(t / CLAW_GROW))
    const alpha =
      1 - clamp01((t - CLAW_FADE[0]) / (CLAW_FADE[1] - CLAW_FADE[0]))
    if (grow <= 0 || alpha <= 0) return
    const r = 6 * grow * (1 + 0.12 * Math.sin(t / 30))
    body.fillStyle(rim, alpha).fillCircle(claw.x, claw.y, r + 1.5)
    body.fillStyle(palette.core, alpha).fillCircle(claw.x, claw.y, r)
    light.fillStyle(0xffffff, alpha).fillCircle(claw.x, claw.y, r * 0.55)
    drawFourPointStar(light, claw.x, claw.y, r * 1.9, palette.core, 0.8 * alpha)
  }

  function drawFlashes(t: number) {
    for (const flash of flashes) {
      const p = (t - flash.at) / FLASH
      if (p < 0 || p >= 1) continue
      const alpha = Math.sin(Math.PI * p)
      drawFourPointStar(
        light,
        flash.x,
        flash.y,
        11 + 9 * p,
        0xffffff,
        0.7 * alpha
      )
      drawFourPointStar(body, flash.x, flash.y, 5 + 4 * p, palette.core, alpha)
    }
  }

  function drawEmbers(t: number) {
    for (const ember of embers) {
      const p = (t - ember.start) / EMBER_LIFE
      if (p < 0 || p >= 1) continue
      const alpha = 1 - clamp01((p - 0.5) / 0.5)
      const x = ember.x + Math.sin(ember.sway + p * 5) * 3
      const y = ember.y + 14 * p
      body.fillStyle(palette.glow, alpha).fillCircle(x, y, 3)
      body.fillStyle(palette.core, alpha).fillCircle(x, y, 1.8)
    }
  }
}
