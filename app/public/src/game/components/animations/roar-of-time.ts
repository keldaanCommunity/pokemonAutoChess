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
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"
import { fillPixelRing } from "./terrain-pulse"
import { fillPixelPolygon } from "./torn-flames"

type Point = { x: number; y: number }
type Anchors = ReturnType<typeof getPokemonAnchors>

// Dialga's RearUp animation: the mouth is open from frame 3 on.
const SPRITE_DURATION = 30 * DURATION_UNIT_MS
const SPRITE_MOUTH_OPEN = 10 * DURATION_UNIT_MS

// The orb leaves for the sky, then drops from it onto the ally.
const RISE = 100
const FALL = 130
const FLIGHT = RISE + FALL - 10
const SKY_HEIGHT = 270
const ORB_RADIUS = 12
const ORB_SPIKES = 6
const MOTE_COUNT = 10
const MOTE_LIFETIME = 130
const CHARGE_TICKS = 8

const COROLLA_PETALS = [16, 12]
const COROLLA_RADIUS = 92
const COROLLA_LIFETIME = 300

const TRAIL_LENGTH = 150
const COLUMN_HALF = 24
const COLUMN_LIFETIME = 190
const MARK_SPACING = 34
const MARK_LIFETIME = 240

// Times from here on are relative to the contact with the ally.
const DIAL_OPEN = 110
const DIAL_SWEPT = 430
const DIAL_CLOSED = 500
const DIAL_TICKS = 12
const DIAL_RADIUS = [54, 72]
const HEXAGON_COUNT = 5
const HEXAGON_BREAK = 0.42
const HEXAGON_LIFETIME = 380
const WAVE_LIFETIME = 210
const WAVE_POINTS = 16
const REVIVAL = DIAL_CLOSED + WAVE_LIFETIME * 0.7
const REVIVAL_LIFETIME = 120
const AFTERMATH = REVIVAL + REVIVAL_LIFETIME

// Height of the winged heart of the RESURRECTION status above the unit.
const HEART_HEIGHT = 45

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

/**
 * Joined petals of light opening on the ground. They thin out into a ring, or
 * close in on the marks of the dial when it opens at the same place.
 */
function drawCorolla(
  graphics: GameObjects.Graphics,
  center: Point,
  age: number,
  dialRadius?: number
) {
  const closing = dialRadius !== undefined
  const progress = age / (closing ? FLIGHT : COROLLA_LIFETIME)
  if (progress <= 0 || progress >= 1) return
  const close = closing ? Quadratic.InOut(clamp01(progress * 2 - 1)) : 0
  const opened =
    COROLLA_RADIUS *
    Linear(0.4, 1, Cubic.Out(closing ? clamp01(progress * 1.6) : progress))
  const outer = Linear(opened, dialRadius ?? opened, close)
  const inner =
    outer *
    (closing
      ? Linear(0.35, 0.62, progress)
      : Linear(0.35, 0.94, Quadratic.In(progress)))
  const span = outer - inner
  const petals = COROLLA_PETALS[closing ? 1 : 0]
  const width = TAU / petals
  // Outer rim, body and heart of the petals, as shares of their length.
  for (const [from, to, half, color] of [
    [0, 1, 0.5, NIGHT],
    [0, 0.9, 0.44, BLUE],
    [0, 0.66, 0.36, SKY],
    [0, 0.34, 0.3, CYAN]
  ]) {
    const side = half * Linear(1, 0.4, close)
    for (let index = 0; index < petals; index++) {
      const angle = index * width + (closing ? 0 : progress * 0.25)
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
          at(near, -side),
          at(shoulder, -side),
          at(far, 0),
          at(shoulder, side),
          at(near, side)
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
  age: number,
  opened: boolean
) {
  if (age <= 0 || age >= DIAL_CLOSED) return
  const ratio = GROUND_EFFECT_HEIGHT_RATIO
  const close = Quadratic.In(
    clamp01((age - DIAL_SWEPT) / (DIAL_CLOSED - DIAL_SWEPT))
  )
  const radius =
    size *
    (opened ? 1 : Linear(0.3, 1, Cubic.Out(clamp01(age / DIAL_OPEN)))) *
    (1 - 0.6 * close)
  const sweep = Quadratic.In(
    clamp01((age - DIAL_OPEN) / (DIAL_SWEPT - DIAL_OPEN))
  )
  const top = -Math.PI / 2
  const hand = top + sweep * TAU
  // The faster the hand runs, the longer the light it drags.
  const comet = Math.min(sweep, 0.1 + 0.32 * sweep) * TAU * (1 - close)
  const wedge = (span: number, reach: number) => {
    const steps = Math.max(2, Math.ceil(span * 6))
    return [
      { x: center.x, y: center.y },
      ...Array.from({ length: steps + 1 }, (_, step) =>
        polar(center, radius * reach, hand - span * (1 - step / steps), ratio)
      )
    ]
  }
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

  if (sweep > 0) {
    for (const [share, color] of [
      [1, BLUE],
      [0.62, SKY],
      [0.3, CYAN]
    ]) {
      if (comet * share > 0.04)
        fillPixelPolygon(graphics, wedge(comet * share, 0.92), color)
    }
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
  // The hand reaches past the rim, where no body hides it.
  for (const [reach, half, color] of [
    [1.06, 6, NIGHT],
    [1, 3.5, WHITE]
  ]) {
    drawTick(graphics, center, 0, radius * reach, hand, half, color, ratio)
  }
  const tip = polar(center, radius * 1.02, hand, ratio)
  drawDisc(graphics, tip, 9, NIGHT)
  drawDisc(graphics, tip, 6, WHITE)
}

/**
 * Hexagonal pane of light, kept upright or its corners blur into a bubble. Once
 * `broken`, it splits into three diamonds that fly apart.
 */
function drawHexagon(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  broken: number
) {
  const corner = (origin: Point, size: number, index: number) =>
    polar(origin, size, Math.PI / 6 + (index / 6) * TAU)
  if (broken <= 0) {
    for (const [grow, color] of [
      [3, NIGHT],
      [0, WHITE],
      [-3.5, SKY]
    ]) {
      fillPixelPolygon(
        graphics,
        Array.from({ length: 6 }, (_, index) =>
          corner(center, radius + grow, index)
        ),
        color
      )
    }
    return
  }
  const scale = 1 - Quadratic.In(broken)
  for (let index = 0; index < 3; index++) {
    const angle = -Math.PI / 6 + (index / 3) * TAU
    // Each diamond reaches from the center of the pane to three of its corners.
    const middle = polar(center, radius * (0.5 + 1.2 * broken), angle)
    const spin = angle + broken * 0.9
    for (const [grow, color] of [
      [3, NIGHT],
      [0, index === 0 ? WHITE : index === 1 ? CYAN : SKY]
    ]) {
      const long = radius * 0.87 * scale + grow
      const short = radius * 0.5 * scale + grow
      if (short - grow < 2) continue
      fillPixelPolygon(
        graphics,
        [
          polar(middle, short, spin),
          polar(middle, long, spin + Math.PI / 2),
          polar(middle, short, spin + Math.PI),
          polar(middle, long, spin - Math.PI / 2)
        ],
        color
      )
    }
  }
}

/**
 * Hoop of light around the body: the rim of the dial, lifted. The half behind
 * the body goes on `back`, the other on `front`.
 */
function drawHoop(
  back: GameObjects.Graphics,
  front: GameObjects.Graphics,
  center: Point,
  radius: number,
  thickness: number
) {
  if (thickness < 2) return
  for (const [layer, from] of [
    [back, Math.PI],
    [front, 0]
  ] as const) {
    for (const [grow, color] of [
      [3, NIGHT],
      [1, BLUE],
      [-1, CYAN],
      [-2.5, WHITE]
    ]) {
      const half = thickness / 2 + grow
      if (half <= 0) continue
      const rim = Array.from({ length: WAVE_POINTS + 1 }, (_, index) =>
        polar(
          center,
          radius + Math.max(0, grow),
          from + (index / WAVE_POINTS) * Math.PI,
          0.36
        )
      )
      fillPixelPolygon(
        layer,
        [
          ...rim.map(({ x, y }) => ({ x, y: y - half })),
          ...rim.map(({ x, y }) => ({ x, y: y + half })).reverse()
        ],
        color
      )
    }
  }
}

/**
 * Dialga roars an orb of time to the sky, which drops on the strongest ally,
 * itself included, where a clock face runs a full turn: the speed gained, then a second life.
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
  const bodyRadius = Phaser.Math.Clamp(Math.abs(width) / 2, 18, 56)
  const dialRadius = Phaser.Math.Clamp(
    Math.abs(width) * 0.62,
    DIAL_RADIUS[0],
    DIAL_RADIUS[1]
  )
  const isSelf = hasAlly && targetX === positionX && targetY === positionY
  const tint = addPokemonTintOverlay(scene, ally, CYAN)
  const glow = addPokemonTintOverlay(scene, ally, CYAN)

  const motes = Array.from({ length: MOTE_COUNT }, (_, index) => ({
    start: (index / MOTE_COUNT) * Math.max(0, launch - MOTE_LIFETIME),
    angle: index * 2.4 + random(-0.3, 0.3),
    distance: random(46, 64),
    size: index % 3 === 0 ? 8 : 6
  }))
  // An arch around the body, which leaves the ally and its dial readable.
  const hexagons = Array.from({ length: HEXAGON_COUNT }, (_, index) => ({
    angle: Phaser.Math.DegToRad(-180 + index * 45 + random(-8, 8)),
    distance: random(16, 26),
    radius: index % 2 === 0 ? random(10, 12) : random(7, 8),
    start: random(0, 40)
  }))

  let launchPoint: Point | undefined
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

  /** Vertical ribbon from its wide end at `from` to its tip at `to`. */
  function drawRay(
    graphics: GameObjects.Graphics,
    x: number,
    from: number,
    to: number,
    half: number
  ) {
    if (half < 2 || Math.abs(to - from) < 4) return
    for (const [share, color] of [
      [1, NIGHT],
      [0.78, BLUE],
      [0.46, CYAN],
      [0.2, WHITE]
    ]) {
      const side = half * share
      const shoulder = Linear(from, to, 0.45)
      fillPixelPolygon(
        graphics,
        [
          { x: x - side, y: from },
          { x: x - side * 0.72, y: shoulder },
          { x, y: to },
          { x: x + side * 0.72, y: shoulder },
          { x: x + side, y: from },
          // Rounded foot, seen from above like the dial.
          { x: x + side * 0.5, y: from + side * 0.4 },
          { x: x - side * 0.5, y: from + side * 0.4 }
        ],
        color
      )
    }
  }

  /** The orb shoots up from the mouth, out of sight. */
  function drawRise(
    graphics: GameObjects.Graphics,
    mouth: Point,
    elapsed: number
  ) {
    const progress = (elapsed - launch) / RISE
    if (progress >= 1.5) return
    const y = mouth.y - SKY_HEIGHT * Quadratic.In(clamp01(progress))
    // The trail follows the orb out of sight.
    const trail = TRAIL_LENGTH * clamp01((1.5 - progress) * 2)
    drawRay(graphics, mouth.x, y, Math.min(mouth.y, y + trail), ORB_RADIUS)
    if (progress < 1) drawOrb(graphics, { x: mouth.x, y }, ORB_RADIUS, elapsed)
  }

  /** It drops onto the ally, in a column of light that carries clock marks. */
  function drawFall(
    layers: { back: GameObjects.Graphics; front: GameObjects.Graphics },
    anchors: Anchors,
    age: number,
    elapsed: number
  ) {
    const progress = 1 + age / FALL
    if (progress <= 0) return
    // Once landed, the column stands behind the ally and leaves it readable.
    const graphics = progress < 1 ? layers.front : layers.back
    const target = { x: anchors.x, y: anchors.center }
    const y = target.y - SKY_HEIGHT * (1 - Quadratic.In(clamp01(progress)))
    const top = target.y - SKY_HEIGHT

    for (
      let height = MARK_SPACING;
      height < SKY_HEIGHT;
      height += MARK_SPACING
    ) {
      const mark = target.y - height
      const passed = (Math.sqrt(1 - height / SKY_HEIGHT) - 1) * FALL
      const life = (age - passed) / MARK_LIFETIME
      if (life <= 0 || life >= 1) continue
      const half =
        ((height / MARK_SPACING) % 3 === 0 ? 24 : 18) * (1 - Quadratic.In(life))
      const center = { x: target.x, y: mark }
      drawTick(graphics, center, -half - 2, half + 2, 0, 3, NIGHT)
      drawTick(graphics, center, -half, half, 0, 1.5, SKY)
    }

    if (progress < 1) {
      drawRay(graphics, target.x, y, top, ORB_RADIUS + 2)
      drawOrb(graphics, { x: target.x, y }, ORB_RADIUS, elapsed)
      return
    }
    const fade = clamp01(1 - age / COLUMN_LIFETIME)
    drawRay(
      graphics,
      target.x,
      anchors.y,
      top,
      COLUMN_HALF * Quadratic.Out(fade)
    )
  }

  function drawContact(
    layers: { back: GameObjects.Graphics; front: GameObjects.Graphics },
    anchors: Anchors,
    age: number
  ) {
    const { back, front } = layers
    const body = { x: anchors.x, y: anchors.center }
    const height = Phaser.Math.Clamp(anchors.y - anchors.top, 36, 120)
    for (const hexagon of hexagons) {
      const life = (age - hexagon.start) / HEXAGON_LIFETIME
      if (life <= 0 || life >= 1) continue
      const reach = 8 + hexagon.distance * Cubic.Out(life)
      const center = {
        x: body.x + Math.cos(hexagon.angle) * (bodyRadius + reach),
        y: body.y + Math.sin(hexagon.angle) * (height / 2 + reach)
      }
      const broken = (life - HEXAGON_BREAK) / (1 - HEXAGON_BREAK)
      drawHexagon(
        front,
        center,
        hexagon.radius * clamp01(0.5 + life * 5),
        broken
      )
    }

    const flash = 1 - age / 70
    if (flash > 0) {
      drawFourPointStar(front, body.x, body.y, 10 + 20 * flash, BLUE, 1)
      drawFourPointStar(front, body.x, body.y, 6 + 16 * flash, WHITE, 1)
    }

    // The closed dial climbs the body as a wave of light: the second life.
    // A thinner echo follows the hoop.
    for (const [late, thickness] of [
      [0.18, 3],
      [0, 7]
    ]) {
      const rise = (age - DIAL_CLOSED) / WAVE_LIFETIME - late
      if (rise <= 0 || rise >= 1) continue
      const fade = clamp01((1 - rise) * 3)
      drawHoop(
        back,
        front,
        {
          x: anchors.x,
          y: anchors.y - (height + 6) * Quadratic.InOut(rise)
        },
        Linear(dialRadius * 0.4, bodyRadius + 8, clamp01(rise * 3)) *
          Linear(0.5, 1, fade),
        thickness * fade
      )
    }
    const revival = (age - REVIVAL) / REVIVAL_LIFETIME
    if (revival > 0 && revival < 1) {
      const heart = { x: anchors.x, y: (ally?.y ?? allyY) - HEART_HEIGHT }
      const size = Math.sin(Math.PI * Math.sqrt(revival))
      drawFourPointStar(front, heart.x, heart.y, 8 + 26 * size, BLUE, 1)
      drawFourPointStar(front, heart.x, heart.y, 4 + 22 * size, WHITE, 1)
    }
  }

  /** Lights the slice of the ally that the wave has just crossed. */
  function drawGlow(age: number) {
    const sprite = ally?.sprite
    const rise = (age - DIAL_CLOSED) / WAVE_LIFETIME
    const lit = rise > 0 && rise < 1.25
    syncPokemonTintOverlay(glow, sprite, lit ? 0.85 : 0)
    if (!lit || !glow?.active || !sprite?.active) return
    const { frame } = sprite
    const head = frame.height * (1 - Quadratic.InOut(clamp01(rise)))
    const tail = frame.height * (1 - Quadratic.In(clamp01(rise - 0.25)))
    glow.setCrop(
      0,
      frame.y + head,
      frame.realWidth,
      Math.max(0, Math.min(frame.height, tail) - head)
    )
  }

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: hasAlly ? contact + AFTERMATH : launch + COROLLA_LIFETIME,
    delay,
    companions: [tint, glow],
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
      drawCorolla(
        ground,
        casterAnchors,
        elapsed - launch,
        isSelf ? dialRadius : undefined
      )
      if (!hasAlly) return

      const age = elapsed - contact
      drawDial(ground, allyAnchors, dialRadius, age, isSelf)
      drawRise(front, mouth, elapsed)
      drawFall({ back, front }, allyAnchors, age, elapsed)
      if (age < 0) return
      drawContact({ back, front }, allyAnchors, age)
      syncPokemonTintOverlay(
        tint,
        ally?.sprite,
        0.5 * getFlashLevel(age, 60, 280)
      )
      drawGlow(age)
    }
  })
}
