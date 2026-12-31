import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  drawFourPointStar,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getFlashLevel,
  getPokemonAnchors,
  getQuadraticBezierPoint,
  getSpriteFrameTimes,
  isBoardCell,
  type QuadraticCurve,
  syncPokemonTintOverlay
} from "./helpers"
import { fillPixelRing } from "./terrain-pulse"
import { fillPixelPolygon } from "./torn-flames"

type Point = { x: number; y: number }
type Anchors = ReturnType<typeof getPokemonAnchors>

// Dialga's RearUp animation: the mouth is open from frame 3 on.
const SPRITE_DURATION = 30 * DURATION_UNIT_MS
const SPRITE_MOUTH_OPEN = 10 * DURATION_UNIT_MS

const FLIGHT = 200
const ORB_RADIUS = 12
const ORB_SPIKES = 6
const MOTE_COUNT = 10
const MOTE_LIFETIME = 130
const CHARGE_TICKS = 8

const COROLLA_PETALS = 16
const COROLLA_RADIUS = 92
const COROLLA_LIFETIME = 300

const TRAIL_LENGTH = 0.5
const TRAIL_STEPS = 12
const MARK_SPACING = 34
const MARK_LIFETIME = 260

// Times from here on are relative to the contact with the ally.
const DIAL_OPEN = 110
const DIAL_SWEPT = 480
const DIAL_CLOSED = 600
const DIAL_TICKS = 12
const DIAL_RADIUS = [54, 72]
const HEXAGON_COUNT = 5
const HEXAGON_LIFETIME = 430
const STREAK_COUNT = 8
const STREAK_LIFETIME = 230
const AFTERMATH = DIAL_SWEPT + STREAK_LIFETIME + 40

// Colors of Dialga's sprite.
const NIGHT = 0x002787
const DEEP = 0x0057af
const BLUE = 0x0f87df
const SKY = 0x67bfe7
const CYAN = 0x97e7f7
const SILVER = 0xdfe7f7
const WHITE = 0xffffff

/**
 * Mouth of Dialga in its RearUp frames, in source pixels, per facing: head
 * down (frames 0 and 1), rising (frame 2), roaring. Facing away (directions 3
 * to 5) it is the edge of the head nearest to the mouth.
 */
const MOUTHS = [
  [35, 44, 35, 27, 35, 29],
  [54, 40, 47, 25, 50, 27],
  [61, 31, 52, 17, 54, 16],
  [59, 17, 56, 12, 56, 12],
  [35, 12, 35, 7, 35, 7],
  [12, 17, 15, 12, 15, 12],
  [10, 31, 19, 17, 17, 16],
  [17, 40, 24, 25, 21, 27]
]

const TAU = Math.PI * 2
const random = Phaser.Math.FloatBetween
const { Cubic, Quadratic } = Phaser.Math.Easing
const { Linear } = Phaser.Math

const polar = (center: Point, radius: number, angle: number, ratio = 1) => ({
  x: center.x + Math.cos(angle) * radius,
  y: center.y + Math.sin(angle) * radius * ratio
})

/** World position of Dialga's mouth, if it plays its ability animation. */
function getMouthPoint(pokemon: PokemonSprite | undefined) {
  const sprite = pokemon?.sprite
  if (!sprite?.active) return undefined
  const match = /\/RearUp\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
  const points = match ? MOUTHS[Number(match[1])] : undefined
  if (!match || !points) return undefined
  const pose = Phaser.Math.Clamp(Number(match[2]) - 1, 0, 2) * 2
  return sprite
    .getWorldTransformMatrix()
    .transformPoint(
      points[pose] + 0.5 - sprite.displayOriginX,
      points[pose + 1] + 0.5 - sprite.displayOriginY
    )
}

function drawDisc(
  graphics: GameObjects.Graphics,
  { x, y }: Point,
  radius: number,
  color: number
) {
  fillPixelRing(graphics, x, y, radius, radius, radius, color)
}

/** Straight mark of a clock face, `from` and `to` its center along `angle`. */
function drawTick(
  graphics: GameObjects.Graphics,
  center: Point,
  from: number,
  to: number,
  angle: number,
  half: number,
  color: number,
  ratio = 1
) {
  if (to <= from || half <= 0) return
  const start = polar(center, from, angle, ratio)
  const end = polar(center, to, angle, ratio)
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1
  const sideX = (-(end.y - start.y) / length) * half
  const sideY = ((end.x - start.x) / length) * half
  fillPixelPolygon(
    graphics,
    [
      { x: start.x + sideX, y: start.y + sideY },
      { x: end.x + sideX, y: end.y + sideY },
      { x: end.x - sideX, y: end.y - sideY },
      { x: start.x - sideX, y: start.y - sideY }
    ],
    color
  )
}

/** Orb of time: a white core in a cyan ball bristling with torn spikes. */
function drawOrb(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  elapsed: number
) {
  if (radius < 2) return
  for (const [grow, color] of [
    [2.5, NIGHT],
    [0, SKY]
  ]) {
    for (let index = 0; index < ORB_SPIKES; index++) {
      const angle = (index / ORB_SPIKES) * TAU + elapsed * 0.006
      const reach = radius * (2.1 + 0.4 * Math.sin(elapsed / 35 + index * 2.3))
      const spread = 0.5 + (grow * 0.9) / radius
      fillPixelPolygon(
        graphics,
        [
          polar(center, radius * 0.8, angle - spread),
          // Leaning tips: the spikes look torn off by the rotation.
          polar(center, reach + grow * 1.6, angle - 0.3),
          polar(center, radius * 0.8, angle + spread)
        ],
        color
      )
    }
  }
  drawDisc(graphics, center, radius + 1, DEEP)
  drawDisc(graphics, center, radius - 1, SKY)
  drawDisc(graphics, center, radius * 0.7, CYAN)
  drawDisc(graphics, center, radius * 0.42, WHITE)
}

/** Joined petals of light opening on the ground, thinning out into a ring. */
function drawCorolla(
  graphics: GameObjects.Graphics,
  center: Point,
  age: number
) {
  const progress = age / COROLLA_LIFETIME
  if (progress <= 0 || progress >= 1) return
  const outer = COROLLA_RADIUS * Linear(0.4, 1, Cubic.Out(progress))
  const inner = outer * Linear(0.35, 0.94, Quadratic.In(progress))
  const span = outer - inner
  const width = TAU / COROLLA_PETALS
  // Outer rim, body and heart of the petals, as shares of their length.
  for (const [from, to, half, color] of [
    [0, 1, 0.5, NIGHT],
    [0, 0.9, 0.44, BLUE],
    [0, 0.66, 0.36, SKY],
    [0, 0.34, 0.3, CYAN]
  ]) {
    for (let index = 0; index < COROLLA_PETALS; index++) {
      const angle = index * width + progress * 0.25
      const near = inner + span * from
      const far = inner + span * to
      const shoulder = near + (far - near) * 0.6
      const at = (radius: number, offset: number) =>
        polar(
          center,
          radius,
          angle + offset * width,
          GROUND_EFFECT_HEIGHT_RATIO
        )
      fillPixelPolygon(
        graphics,
        [
          at(near, -half),
          at(shoulder, -half),
          at(far, 0),
          at(shoulder, half),
          at(near, half)
        ],
        color
      )
    }
  }
}

/** Clock face on the ground whose hand runs one full turn, faster and faster. */
function drawDial(
  graphics: GameObjects.Graphics,
  center: Point,
  size: number,
  age: number
) {
  if (age <= 0 || age >= DIAL_CLOSED) return
  const ratio = GROUND_EFFECT_HEIGHT_RATIO
  const close = Quadratic.In(
    clamp01((age - DIAL_SWEPT) / (DIAL_CLOSED - DIAL_SWEPT))
  )
  const radius =
    size *
    Linear(0.3, 1, Cubic.Out(clamp01(age / DIAL_OPEN))) *
    (1 - 0.6 * close)
  const sweep = Quadratic.In(
    clamp01((age - DIAL_OPEN) / (DIAL_SWEPT - DIAL_OPEN))
  )
  const top = -Math.PI / 2
  const ring = (offset: number, thickness: number, color: number) =>
    fillPixelRing(
      graphics,
      center.x,
      center.y,
      radius + offset,
      (radius + offset) * ratio,
      thickness * (1 - close * 0.6),
      color
    )

  // Time already run, lit behind the hand.
  if (sweep > 0) {
    const steps = Math.max(2, Math.ceil(sweep * 32))
    const sector = [new Phaser.Math.Vector2(center.x, center.y)]
    for (let step = 0; step <= steps; step++) {
      const { x, y } = polar(
        center,
        radius - 4,
        top + (step / steps) * sweep * TAU,
        ratio
      )
      sector.push(new Phaser.Math.Vector2(x, y))
    }
    graphics.fillStyle(BLUE, 0.45 * (1 - close))
    graphics.fillPoints(sector, true)
  }

  ring(3, 11, NIGHT)
  ring(1, 7, BLUE)
  ring(0, 3, CYAN)

  for (let index = 0; index < DIAL_TICKS; index++) {
    const angle = top + (index / DIAL_TICKS) * TAU
    const lit = sweep * DIAL_TICKS >= index && sweep > 0
    const from = radius * (index % 3 === 0 ? 0.6 : 0.74)
    drawTick(graphics, center, from - 2, radius, angle, 5, NIGHT, ratio)
    drawTick(
      graphics,
      center,
      from,
      radius,
      angle,
      index % 3 === 0 ? 3 : 2,
      lit ? WHITE : SKY,
      ratio
    )
  }

  if (close > 0) return
  const angle = top + sweep * TAU
  for (const [reach, half, color] of [
    [0.92, 5.5, NIGHT],
    [0.86, 3, WHITE]
  ]) {
    drawTick(graphics, center, 0, radius * reach, angle, half, color, ratio)
  }
}

/** Hexagonal pane of light, kept upright or its corners blur into a bubble. */
function drawHexagon(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number
) {
  const corners = (size: number) =>
    Array.from({ length: 6 }, (_, index) =>
      polar(center, size, Math.PI / 6 + (index / 6) * TAU)
    )
  fillPixelPolygon(graphics, corners(radius + 3), NIGHT)
  fillPixelPolygon(graphics, corners(radius), WHITE)
  if (radius > 7) fillPixelPolygon(graphics, corners(radius - 3.5), SKY)
}

/**
 * Dialga roars an orb of time to the strongest ally, itself included, where a
 * clock face runs a full turn: the speed gained, then a second life.
 */
export const roarOfTimeAnimation: AbilityAnimation = ({
  scene,
  pokemonsOnBoard,
  positionX,
  positionY,
  targetX,
  targetY,
  flip,
  delay
}) => {
  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  // No ally is left to bless when the whole team already has its resurrection.
  const hasAlly = isBoardCell(targetX, targetY)
  const [allyX, allyY] = hasAlly
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [casterX, casterY]
  const ally = hasAlly
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined

  const [launch] = getSpriteFrameTimes(
    caster,
    Ability.ROAR_OF_TIME,
    SPRITE_DURATION,
    [SPRITE_MOUTH_OPEN]
  )
  const contact = launch + FLIGHT

  let casterAnchors = getPokemonAnchors(caster, { x: casterX, y: casterY })
  let allyAnchors = getPokemonAnchors(ally, { x: allyX, y: allyY })
  const width =
    (ally?.sprite?.frame.cutWidth ?? 0) * (ally?.sprite?.scaleX ?? 1)
  const dialRadius = Phaser.Math.Clamp(
    Math.abs(width) * 0.62,
    DIAL_RADIUS[0],
    DIAL_RADIUS[1]
  )
  const tint = addPokemonTintOverlay(scene, ally, CYAN)

  const motes = Array.from({ length: MOTE_COUNT }, (_, index) => ({
    start: (index / MOTE_COUNT) * Math.max(0, launch - MOTE_LIFETIME),
    angle: index * 2.4 + random(-0.3, 0.3),
    distance: random(46, 64),
    size: index % 3 === 0 ? 8 : 6
  }))
  const hexagons = Array.from({ length: HEXAGON_COUNT }, (_, index) => ({
    angle: -Math.PI / 2 + ((index + random(-0.3, 0.3)) / HEXAGON_COUNT) * TAU,
    distance: random(40, 62),
    radius: index % 2 === 0 ? random(13, 16) : random(8, 10),
    start: random(0, 40)
  }))
  const streaks = Array.from({ length: STREAK_COUNT }, (_, index) => ({
    angle: ((index + random(-0.25, 0.25)) / STREAK_COUNT) * TAU,
    start: random(0, 40),
    length: random(20, 32),
    climb: random(0.7, 1.15)
  }))

  let launchPoint: Point | undefined
  const getPath = (start: Point): QuadraticCurve => {
    const end = { x: allyAnchors.x, y: allyAnchors.center }
    const distance = Math.hypot(end.x - start.x, end.y - start.y)
    return {
      start,
      // Enough lift for the orb to fall back on Dialga itself.
      control: {
        x: (start.x + end.x) / 2,
        y: Math.min(start.y, end.y) - 46 - distance * 0.12
      },
      end
    }
  }

  function drawCharge(
    graphics: GameObjects.Graphics,
    mouth: Point,
    elapsed: number
  ) {
    const progress = clamp01(elapsed / launch)
    for (const mote of motes) {
      const age = (elapsed - mote.start) / MOTE_LIFETIME
      if (age <= 0 || age >= 1) continue
      const { x, y } = polar(
        mouth,
        mote.distance * (1 - Quadratic.In(age)),
        mote.angle + age * 1.1
      )
      const half = Math.max(2, (mote.size * (1 - age * 0.4)) / 2)
      graphics.fillStyle(NIGHT, 1)
      graphics.fillRect(x - half - 2, y - half - 2, half * 2 + 4, half * 2 + 4)
      graphics.fillStyle(age > 0.5 ? WHITE : CYAN, 1)
      graphics.fillRect(x - half, y - half, half * 2, half * 2)
    }
    // Marks of a clock face closing in on the orb.
    const radius = Linear(46, 22, Quadratic.In(progress))
    const length = 10 * clamp01(progress * 4)
    for (let index = 0; index < CHARGE_TICKS; index++) {
      const angle = (index / CHARGE_TICKS) * TAU + elapsed * 0.005
      drawTick(
        graphics,
        mouth,
        radius - 2,
        radius + length + 2,
        angle,
        3,
        NIGHT
      )
      drawTick(graphics, mouth, radius, radius + length, angle, 1.5, SILVER)
    }
    drawOrb(graphics, mouth, ORB_RADIUS * Quadratic.Out(progress), elapsed)
  }

  function drawFlight(
    graphics: GameObjects.Graphics,
    path: QuadraticCurve,
    elapsed: number
  ) {
    const age = elapsed - launch
    const progress = age / FLIGHT

    // The orb leaves clock marks along its way.
    const distance = Math.hypot(
      path.end.x - path.start.x,
      path.end.y - path.start.y
    )
    const marks = Math.floor(distance / MARK_SPACING)
    for (let index = 1; index <= marks; index++) {
      const t = index / (marks + 1)
      const life = (age - t * FLIGHT) / MARK_LIFETIME
      if (life <= 0 || life >= 1) continue
      const center = getQuadraticBezierPoint(path, t)
      const ahead = getQuadraticBezierPoint(path, t + 0.02)
      const angle =
        Math.atan2(ahead.y - center.y, ahead.x - center.x) + Math.PI / 2
      const half = (index % 3 === 0 ? 15 : 10) * (1 - Quadratic.In(life))
      drawTick(graphics, center, -half - 2, half + 2, angle, 3, NIGHT)
      drawTick(graphics, center, -half, half, angle, 1.5, SKY)
    }

    // Tapered tail, which catches up with the ally once the orb has landed.
    const first = clamp01(progress - TRAIL_LENGTH)
    const last = clamp01(progress)
    if (last > first) {
      for (const [half, color] of [
        [ORB_RADIUS, NIGHT],
        [ORB_RADIUS - 2.5, BLUE],
        [ORB_RADIUS - 6, CYAN]
      ]) {
        const left: Point[] = []
        const right: Point[] = []
        for (let step = 0; step <= TRAIL_STEPS; step++) {
          const t = Linear(first, last, step / TRAIL_STEPS)
          const from = getQuadraticBezierPoint(path, t - 0.01)
          const to = getQuadraticBezierPoint(path, t + 0.01)
          const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
          // Measured from the orb, so that the tail stays thin as it lands.
          const share = clamp01(1 - (progress - t) / TRAIL_LENGTH)
          const sway = Math.sin(t * 16 - elapsed * 0.03) * 2.5 * (1 - share)
          const { x, y } = getQuadraticBezierPoint(path, t)
          const normalX = -(to.y - from.y) / length
          const normalY = (to.x - from.x) / length
          left.push({
            x: x + normalX * (sway + half * share),
            y: y + normalY * (sway + half * share)
          })
          right.unshift({
            x: x + normalX * (sway - half * share),
            y: y + normalY * (sway - half * share)
          })
        }
        fillPixelPolygon(graphics, [...left, ...right], color)
      }
    }
    if (progress < 1)
      drawOrb(
        graphics,
        getQuadraticBezierPoint(path, progress),
        ORB_RADIUS,
        elapsed
      )
  }

  function drawContact(
    layers: { back: GameObjects.Graphics; front: GameObjects.Graphics },
    anchors: Anchors,
    age: number
  ) {
    const { back, front } = layers
    const body = { x: anchors.x, y: anchors.center }
    for (const hexagon of hexagons) {
      const life = (age - hexagon.start) / HEXAGON_LIFETIME
      if (life <= 0 || life >= 1) continue
      const center = polar(
        body,
        10 + hexagon.distance * Cubic.Out(life),
        hexagon.angle,
        0.8
      )
      center.y -= 10 * life
      const radius = hexagon.radius * clamp01((1 - life) * 2.5)
      if (radius >= 2) drawHexagon(front, center, radius)
    }

    const flash = 1 - age / 90
    if (flash > 0) {
      drawFourPointStar(front, body.x, body.y, 10 + 24 * flash, BLUE, 1)
      drawFourPointStar(front, body.x, body.y, 6 + 20 * flash, WHITE, 1)
    }

    // The closed dial climbs the body as light: the second life.
    const height = Phaser.Math.Clamp(anchors.y - anchors.top, 44, 110)
    for (const streak of streaks) {
      const life = (age - DIAL_SWEPT - streak.start) / STREAK_LIFETIME
      if (life <= 0 || life >= 1) continue
      const base = polar(
        anchors,
        dialRadius * Linear(0.7, 0.45, life),
        streak.angle,
        GROUND_EFFECT_HEIGHT_RATIO
      )
      base.y -= height * streak.climb * Quadratic.Out(life)
      const length = streak.length * clamp01((1 - life) * 2)
      const layer = Math.sin(streak.angle) < 0 ? back : front
      for (const [half, color] of [
        [5, DEEP],
        [3, CYAN],
        [1.5, WHITE]
      ]) {
        fillPixelPolygon(
          layer,
          [
            { x: base.x, y: base.y - length },
            { x: base.x + half, y: base.y - length * 0.35 },
            { x: base.x, y: base.y },
            { x: base.x - half, y: base.y - length * 0.35 }
          ],
          color
        )
      }
    }
  }

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: hasAlly ? contact + AFTERMATH : launch + COROLLA_LIFETIME,
    delay,
    companions: [tint],
    onUpdate: (elapsed) => {
      // A unit that dies meanwhile leaves its effect where it stood.
      if (caster?.active)
        casterAnchors = getPokemonAnchors(caster, casterAnchors)
      if (ally?.active) allyAnchors = getPokemonAnchors(ally, allyAnchors)

      const mouth = launchPoint ??
        getMouthPoint(caster) ?? {
          x: casterAnchors.x,
          y: casterAnchors.top + 14
        }
      if (elapsed < launch) {
        drawCharge(front, mouth, elapsed)
        return
      }
      launchPoint = mouth
      drawCorolla(ground, casterAnchors, elapsed - launch)
      if (!hasAlly) return

      const age = elapsed - contact
      drawDial(ground, allyAnchors, dialRadius, age)
      drawFlight(front, getPath(mouth), elapsed)
      if (age < 0) return
      drawContact({ back, front }, allyAnchors, age)
      syncPokemonTintOverlay(
        tint,
        ally?.sprite,
        0.5 * getFlashLevel(age, 60, 280) +
          0.45 * getFlashLevel(age - DIAL_SWEPT, 60, 230)
      )
    }
  })
}
