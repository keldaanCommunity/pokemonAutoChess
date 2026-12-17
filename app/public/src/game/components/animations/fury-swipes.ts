import Phaser from "phaser"
import {
  type AbilityAnimation,
  AnimationType
} from "../../../../../types/Animation"
import { Pkm, PkmByIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawFourPointStar,
  findPokemonAt,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

const { FloatBetween } = Phaser.Math

// Timeline in ms from the cast; the server hits at k * round(1000 / hits).
/** Hits at 0 AP, like the server for one to three stars. */
const BASE_HITS = 5
/**
 * Swipes drawn at most; past it they are spread over the same second, since
 * more would not read any differently.
 */
const MAX_HITS = 30
/** Swipe start after its damage tick; its blade crosses the body in REVEAL. */
const SWIPE_LEAD = 20
const REVEAL = 70
const TRAIL_LAG = 15
const HOLD = 60
const THIN = 100
/** Scars kept on the body; older ones fade when a newer swipe lands. */
const MAX_SCARS = 4
const SCAR_FADE = 120
/** The finisher's scars hold this long after its contact, then fade. */
const FINISH_SCAR_HOLD = 220
/** Second blade set of the finisher's X, after the first. */
const FINISH_CROSS_GAP = 35
const END_MARGIN = 20

const BLADE_COUNT = 3
const BLADE_WIDTH = 6
const BLADE_SPACING = 13
const SCAR_WIDTH = 3
/** Lean of the blades from vertical; swipes alternate sides to form X marks. */
const LEAN = 0.65
const RUN_UP = 0.4
const FOLLOW = 0.15
/** Share of the path retracted behind the blade, then kept off the scar. */
const TRAIL = 0.3
const SCAR_TAIL = 0.45
const SCAR_HEAD = 0.8
const EDGE_SHARE = 0.18
/** Swipes grow over the combo; the finisher is bigger, within the target's cell. */
const SCALE_FIRST = 0.85
const SCALE_LAST = 1.15
const SCALE_FINISH = 1.4
const MAX_LENGTH = 100

const FLASH = 80
const FINISH_FLASH = 140
const SPARK_COUNT = 4
const FINISH_SPARK_COUNT = 10
const SPARK_LIFE = 220
const TINT_PEAK = 40
const TINT_END = 150
const TINT_ALPHA = 0.45
const FINISH_TINT_ALPHA = 0.65

// Sampled from the claws Ursaring's sprite draws, with an orange halo.
const WHITE = 0xffffff
const PALE = 0xfff79f
const YELLOW = 0xfff700
const GOLD = 0xdfb700
const GLOW = 0xf08a10
const RIM = 0x4a2604
const SCAR = 0x7a1608
const SCAR_CORE = 0xd83a1a
const TINT = 0xffeaa0

/** Caster frames shown before and after each strike, within the hit interval. */
const WINDUP_MAX = 60
const WINDUP_SHARE = 0.35
const STRIKE_HOLD_MAX = 70
const STRIKE_HOLD_SHARE = 0.4
/** How long to wait for the caster's ability animation to start (state patch). */
const SYNC_WAIT = 150

type StrikeFrames = { windup: number[]; strike: number; follow: number[] }

/**
 * Frames of each caster's ability animation (`pokemon-animations.ts`) that draw a
 * claw, cycled one per hit so every drawn swipe shows on its procedural contact.
 */
const STRIKE_PLANS: Partial<
  Record<Pkm, { anim: AnimationType; strikes: StrikeFrames[]; outro: number }>
> = {
  [Pkm.TEDDIURSA]: {
    anim: AnimationType.MultiScratch,
    strikes: [
      { windup: [3, 4], strike: 5, follow: [6] },
      { windup: [7, 8], strike: 9, follow: [10] }
    ],
    outro: 11
  },
  [Pkm.URSARING]: {
    anim: AnimationType.MultiStrike,
    strikes: [
      { windup: [3, 4], strike: 5, follow: [6] },
      { windup: [7, 8], strike: 9, follow: [10] }
    ],
    outro: 11
  },
  [Pkm.URSALUNA]: {
    anim: AnimationType.Strike,
    strikes: [{ windup: [4, 5], strike: 6, follow: [7] }],
    outro: 8
  }
}

type FrameStep = { time: number; frame: number }

/**
 * Frame schedule for the caster: the animation's lead-in before the first windup,
 * then for hit k a windup, the strike frame on `contacts[k]` and a follow-through.
 * Returns the steps and the time the remaining frames are handed back to Phaser.
 */
function getCasterSchedule(
  strikes: StrikeFrames[],
  contacts: number[],
  interval: number
) {
  const windup = Math.min(WINDUP_MAX, interval * WINDUP_SHARE)
  const hold = Math.min(STRIKE_HOLD_MAX, interval * STRIKE_HOLD_SHARE)
  const steps: FrameStep[] = []
  const spread = (frames: number[], from: number, to: number) => {
    frames.forEach((frame, i) => {
      steps.push({ time: from + ((to - from) * i) / frames.length, frame })
    })
  }
  const intro = Array.from({ length: strikes[0].windup[0] }, (_, i) => i)
  spread(intro, 0, Math.max(0, contacts[0] - windup))
  contacts.forEach((contact, k) => {
    const plan = strikes[k % strikes.length]
    spread(plan.windup, contact - windup, contact)
    steps.push({ time: contact, frame: plan.strike })
    const next = contacts[k + 1]
    spread(
      plan.follow,
      contact + hold,
      next === undefined ? contact + hold + windup : next - windup
    )
  })
  const last = contacts[contacts.length - 1]
  return { steps, windup, release: last + hold + windup }
}

/**
 * Drives the caster's ability animation from the cast clock, then resumes it at its
 * outro so it completes, unlocks and returns to idle as usual.
 */
function createCasterSync(
  caster: PokemonSprite | undefined,
  contacts: number[],
  interval: number
) {
  const plan = caster && STRIKE_PLANS[PkmByIndex[caster.pokemon.index]]
  if (!caster || !plan || contacts.length === 0) return undefined
  const { steps, windup, release } = getCasterSchedule(
    plan.strikes,
    contacts,
    interval
  )
  const marker = `/${plan.anim}/`
  let state: "waiting" | "driving" | "done" = "waiting"
  let animKey = ""

  const states = () =>
    [caster.sprite?.anims, caster.shadow?.anims].filter(
      (anims): anims is Phaser.Animations.AnimationState => !!anims
    )
  const owned = () =>
    caster.active && caster.sprite?.anims?.currentAnim?.key === animKey

  function finish(frame: number) {
    if (state === "driving" && owned()) {
      for (const anims of states()) {
        const target = anims.currentAnim?.frames[frame]
        if (target) anims.resume(target)
        else anims.resume()
      }
    }
    state = "done"
  }

  return {
    /** `stopAt`: first contact whose swipe is skipped (target gone). */
    update(t: number, stopAt: number) {
      if (state === "done") return
      if (state === "waiting") {
        const key = caster.active ? caster.sprite?.anims?.currentAnim?.key : ""
        if (key?.includes(marker) && caster.sprite.anims.isPlaying) {
          animKey = key
          state = "driving"
        } else {
          if (t > SYNC_WAIT) state = "done"
          return
        }
      }
      if (!owned()) {
        state = "done"
        return
      }
      if (t >= Math.min(release, stopAt - windup)) {
        finish(plan.outro)
        return
      }
      let frame = steps[0].frame
      for (const step of steps) {
        if (step.time > t) break
        frame = step.frame
      }
      for (const anims of states()) {
        const target = anims.currentAnim?.frames[frame]
        if (target) anims.pause(target)
      }
    },
    /** Hands the animation back if the effect is cleared mid-combo. */
    release() {
      finish(plan.outro)
    }
  }
}

type Point = { x: number; y: number }

type Blade = {
  /** Offsets from the target's ground point at the cast, so blades follow it. */
  entry: Point
  control: Point
  exit: Point
  width: number
}

type Swipe = {
  start: number
  contact: number
  /** When its scars start fading. */
  scarEnd: number
  blades: Blade[]
}

type Spark = {
  start: number
  origin: Point
  angle: number
  reach: number
  length: number
  width: number
}

type Flash = {
  start: number
  life: number
  origin: Point
  size: number
  finish: boolean
}

function bladePoint(blade: Blade, t: number): Point {
  const u = 1 - t
  return {
    x:
      u * u * blade.entry.x +
      2 * u * t * blade.control.x +
      t * t * blade.exit.x,
    y:
      u * u * blade.entry.y + 2 * u * t * blade.control.y + t * t * blade.exit.y
  }
}

/**
 * Fury Swipes: one gold claw rake per server hit, alternating sides to cross into
 * X marks and growing over the combo. Each leaves dark red scars on the target
 * (the last few stay), and the last hit is a bigger double rake with a wide flash.
 */
export const furySwipesAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  ap,
  data,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY) || !isBoardCell(targetX, targetY))
    return
  const [casterCellX] = transformEntityCoordinates(positionX, positionY, flip)
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const [targetCellX, targetCellY] = transformEntityCoordinates(
    targetX,
    targetY,
    flip
  )
  const target = findPokemonAt(pokemonsOnBoard, targetX, targetY)
  const anchors = getPokemonAnchors(target, { x: targetCellX, y: targetCellY })
  const origin = { x: target?.x ?? 0, y: target?.y ?? 0 }

  const payloadHits = Number(data?.hits)
  const hits = Phaser.Math.Clamp(
    Number.isFinite(payloadHits) && payloadHits > 0
      ? Math.round(payloadHits)
      : Math.round(BASE_HITS * (1 + (ap ?? 0) / 100)),
    1,
    MAX_HITS
  )
  const interval = Math.round(1000 / hits)
  const finisher = hits >= 2

  // Blades cut downward; the first leans away from the caster's side.
  const side = targetCellX < casterCellX ? -1 : 1
  const bodyHeight = anchors.y - anchors.top
  const mid = { x: 0, y: (anchors.top + anchors.y) / 2 + 2 - anchors.y }

  function makeBlades(lean: number, scale: number, jitter: Point): Blade[] {
    const along = { x: Math.sin(lean), y: Math.cos(lean) }
    const across = { x: along.y, y: -along.x }
    const length = Math.min(
      Phaser.Math.Clamp(bodyHeight + 30, 60, 84) * scale,
      MAX_LENGTH
    )
    return Array.from({ length: BLADE_COUNT }, (_, k) => {
      const shift =
        (k - (BLADE_COUNT - 1) / 2) * BLADE_SPACING * scale +
        FloatBetween(-1, 1)
      const x = mid.x + jitter.x + across.x * shift
      const y = mid.y + jitter.y + across.y * shift
      const half = length / 2 + FloatBetween(-3, 3)
      const before = half * (1 + RUN_UP)
      const after = half * (1 + FOLLOW)
      const shiftAlong = (before - after) / 2
      const bow = 5 * scale
      return {
        entry: { x: x - along.x * before, y: y - along.y * before },
        exit: { x: x + along.x * after, y: y + along.y * after },
        control: {
          x: x + along.x * shiftAlong - across.x * bow,
          y: y + along.y * shiftAlong - across.y * bow
        },
        width: BLADE_WIDTH * scale
      }
    })
  }

  const swipes: Swipe[] = []
  const sparks: Spark[] = []
  const flashes: Flash[] = []
  for (let k = 0; k < hits; k++) {
    const last = finisher && k === hits - 1
    const start = k * interval + SWIPE_LEAD
    const contact = start + REVEAL
    const scale = last
      ? SCALE_FINISH
      : SCALE_FIRST + ((SCALE_LAST - SCALE_FIRST) * k) / Math.max(1, hits - 2)
    const lean = LEAN * side * (k % 2 === 0 ? 1 : -1) + FloatBetween(-0.1, 0.1)
    const jitter = last
      ? { x: 0, y: 0 }
      : { x: FloatBetween(-6, 6), y: FloatBetween(-4, 4) }
    swipes.push({
      start,
      contact,
      scarEnd: 0,
      blades: makeBlades(lean, scale, jitter)
    })
    if (last) {
      swipes.push({
        start: start + FINISH_CROSS_GAP,
        contact: contact + FINISH_CROSS_GAP,
        scarEnd: 0,
        blades: makeBlades(-lean, scale, jitter)
      })
    }
    const center = {
      x: mid.x + jitter.x,
      y: anchors.center - anchors.y + jitter.y
    }
    flashes.push({
      start: contact,
      life: last ? FINISH_FLASH : FLASH,
      origin: center,
      size: last ? 30 : 14 * scale,
      finish: last
    })
    const along = Math.atan2(Math.cos(lean), Math.sin(lean))
    const count = last ? FINISH_SPARK_COUNT : SPARK_COUNT
    for (let i = 0; i < count; i++) {
      // Most fly on along the cut; the finisher's burst opens all around.
      const angle = last
        ? (Math.PI * 2 * i) / count + FloatBetween(-0.3, 0.3)
        : along + (i === 0 ? Math.PI : 0) + FloatBetween(-0.7, 0.7)
      sparks.push({
        start: contact + FloatBetween(0, 25),
        origin: center,
        angle,
        reach: (last ? FloatBetween(34, 48) : FloatBetween(22, 34)) * scale,
        length: (last ? 14 : 10) * scale,
        width: last ? 4 : 3
      })
    }
  }

  // Each swipe's scars fade once MAX_SCARS newer swipes have landed.
  const finishContact = swipes[swipes.length - 1].contact
  swipes.forEach((swipe, i) => {
    const newer = swipes[i + MAX_SCARS]
    swipe.scarEnd = newer ? newer.contact : finishContact + FINISH_SCAR_HOLD
  })
  const duration = finishContact + FINISH_SCAR_HOLD + SCAR_FADE + END_MARGIN

  const tint = target ? addPokemonTintOverlay(scene, target, TINT) : undefined
  const hitContacts = Array.from(
    { length: hits },
    (_, k) => k * interval + SWIPE_LEAD + REVEAL
  )
  const casterSync = createCasterSync(caster, hitContacts, interval)
  // Swipes landing after the target is gone are not drawn.
  let goneAt = Number.POSITIVE_INFINITY
  let offset = { x: anchors.x, y: anchors.y }

  const [body, light] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration,
    delay,
    companions: [tint],
    onUpdate: (t) => {
      if (target) {
        if (target.active && goneAt === Number.POSITIVE_INFINITY) {
          offset = {
            x: anchors.x + target.x - origin.x,
            y: anchors.y + target.y - origin.y
          }
        } else if (goneAt === Number.POSITIVE_INFINITY) {
          goneAt = t
        }
      }
      // Once the target is gone, the caster stops at its next windup.
      casterSync?.update(
        t,
        hitContacts.find((contact) => contact - REVEAL >= goneAt) ??
          Number.POSITIVE_INFINITY
      )
      drawTint(t)
      for (const swipe of swipes) {
        if (swipe.start >= goneAt) continue
        for (const blade of swipe.blades) drawBlade(blade, swipe, t)
      }
      for (const flash of flashes) {
        if (flash.start - REVEAL < goneAt) drawFlash(flash, t)
      }
      for (const spark of sparks) {
        if (spark.start - REVEAL < goneAt) drawSpark(spark, t)
      }
    }
  })
  light.setBlendMode(Phaser.BlendModes.ADD)
  body.once(Phaser.GameObjects.Events.DESTROY, () => casterSync?.release())

  /** A gold blade sweeping down with a lit leading edge, thinning to a scar. */
  function drawBlade(blade: Blade, swipe: Swipe, t: number) {
    const age = t - swipe.start
    const fadeEnd = swipe.scarEnd + SCAR_FADE
    if (age < 0 || t >= fadeEnd) return
    const head =
      Phaser.Math.Easing.Cubic.Out(clamp01(age / REVEAL)) -
      (1 - SCAR_HEAD) * clamp01((age - REVEAL - HOLD) / THIN)
    const thin = clamp01((age - REVEAL - HOLD) / THIN)
    const tail =
      TRAIL *
        Phaser.Math.Easing.Cubic.Out(clamp01((age - TRAIL_LAG) / REVEAL)) +
      (SCAR_TAIL - TRAIL) * thin
    const moving = age < REVEAL
    const width = blade.width + (SCAR_WIDTH - blade.width) * thin
    const alpha = 1 - clamp01((t - swipe.scarEnd) / SCAR_FADE)
    const glow = interpolateColor(GLOW, SCAR, thin)
    const core = interpolateColor(YELLOW, SCAR_CORE, thin)
    const rimAlpha = alpha * (1 - 0.5 * thin)
    const segments = 16
    const span = head - tail
    if (span <= 0) return
    let previous = shifted(bladePoint(blade, tail))
    for (let i = 1; i <= segments; i++) {
      const from = tail + (span * (i - 1)) / segments
      const to = tail + (span * i) / segments
      const point = shifted(bladePoint(blade, to))
      // Tapered at both ends of the visible part.
      const w =
        width * Math.sin((Math.PI * (from + to - 2 * tail)) / 2 / span) ** 0.6
      body.lineStyle(Math.max(1, w) + 2, RIM, rimAlpha)
      body.lineBetween(previous.x, previous.y, point.x, point.y)
      body.lineStyle(Math.max(1, w), glow, alpha)
      body.lineBetween(previous.x, previous.y, point.x, point.y)
      body.lineStyle(Math.max(1, w * 0.55), core, alpha)
      body.lineBetween(previous.x, previous.y, point.x, point.y)
      if (thin < 1 && w > 3) {
        light.lineStyle(w * 0.25, PALE, alpha * (1 - thin) ** 2)
        light.lineBetween(previous.x, previous.y, point.x, point.y)
      }
      if (moving && to > head - EDGE_SHARE) {
        light.lineStyle(Math.max(2, w * 0.7), WHITE, alpha)
        light.lineBetween(previous.x, previous.y, point.x, point.y)
      }
      previous = point
    }
  }

  function drawFlash(flash: Flash, t: number) {
    const p = (t - flash.start) / flash.life
    if (p < 0 || p >= 1) return
    const alpha = Math.sin(Math.PI * p)
    const size = flash.size * (1 + 0.5 * p)
    const { x, y } = shifted(flash.origin)
    drawFourPointStar(light, x, y, size, GOLD, 0.8 * alpha)
    drawFourPointStar(light, x, y, size * 0.47, WHITE, alpha)
  }

  function drawSpark(spark: Spark, t: number) {
    const p = (t - spark.start) / SPARK_LIFE
    if (p < 0 || p >= 1) return
    const travel = Phaser.Math.Easing.Quadratic.Out(p) * spark.reach
    const cos = Math.cos(spark.angle)
    const sin = Math.sin(spark.angle)
    const o = shifted(spark.origin)
    const x = o.x + cos * travel
    const y = o.y + sin * travel
    const alpha = 1 - clamp01((p - 0.55) / 0.45)
    const length = spark.length * (1 - 0.5 * p)
    body.lineStyle(spark.width + 2, RIM, alpha)
    body.lineBetween(
      x + cos,
      y + sin,
      x - cos * (length + 1),
      y - sin * (length + 1)
    )
    body.lineStyle(spark.width, interpolateColor(YELLOW, GLOW, p), alpha)
    body.lineBetween(x, y, x - cos * length, y - sin * length)
  }

  function drawTint(t: number) {
    if (!target) return
    let strength = 0
    for (const flash of flashes) {
      if (flash.start - REVEAL >= goneAt) continue
      const age = t - flash.start
      if (age < 0 || age >= TINT_END) continue
      const peak = flash.finish ? FINISH_TINT_ALPHA : TINT_ALPHA
      const a =
        age < TINT_PEAK
          ? age / TINT_PEAK
          : 1 - (age - TINT_PEAK) / (TINT_END - TINT_PEAK)
      strength = Math.max(strength, peak * a)
    }
    syncPokemonTintOverlay(tint, target.sprite, strength * target.sprite.alpha)
  }

  function shifted(point: Point): Point {
    return { x: offset.x + point.x, y: offset.y + point.y }
  }
}
