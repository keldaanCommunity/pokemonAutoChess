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

const TAU = Math.PI * 2

type Point = { x: number; y: number }
/** Points given along a ray from the center, then to its side. */
type Shape = [number, number][]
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

// Time Gear of Pokemon Mystery Dungeon. Lengths are shares of its radius.
const GEAR_TEETH = 6
const GEAR_RADIUS = 98
const GEAR_ROOT = 0.79
const GEAR_TOOTH = 0.23
const GEAR_HOLE = 0.24
const GEAR_FLASH = 160
const GEAR_OPEN = 150
const GEAR_CLOSE = 90
// It turns notch by notch: a few while the orb travels, then one per hour.
const GEAR_NOTCH = TAU / 36
const GEAR_WAIT = 6

const TRAIL_LENGTH = 150
const COLUMN_HALF = 24
const COLUMN_LIFETIME = 190
const MARK_SPACING = 34
const MARK_LIFETIME = 240

// Times from here on are relative to the contact with the ally.
const DIAL_OPEN = 110
const DIAL_SWEPT = 430
const DIAL_CLOSED = 500
const DIAL_RADIUS = [94, 108]
// Ornament around the Time Gears, as shares of the dial radius: a ring with
// inner teeth, rays on the hours, and two winged spikes between noon and three
// and between six and nine. A ray at noon would stick out above the ally's head.
const DIAL_RING = 0.5
const DIAL_RAYS = [3, 4, 5, 6, 9, 10, 11]
const DIAL_SPIKES = [1.5, 7.5]
const RAY: Shape = [
  [0.58, -0.06],
  [0.74, -0.09],
  [0.86, -0.09],
  [1, 0],
  [0.86, 0.09],
  [0.74, 0.09],
  [0.58, 0.06]
]
const SPIKE: Shape = [
  [0.46, -0.07],
  [0.76, -0.08],
  [1.06, 0],
  [0.76, 0.08],
  [0.46, 0.07]
]
const TOOTH: Shape = [
  [0.48, -0.13],
  [0.34, -0.07],
  [0.34, 0.07],
  [0.48, 0.13]
]
// Half a wing of a spike: angle from the spike, and distance to the center.
const WING: Shape = [
  [0, 0.84],
  [0.3, 0.84],
  [0.56, 0.8],
  [0.56, 0.62],
  [0.44, 0.62],
  [0.4, 0.73],
  [0, 0.73]
]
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

const GEAR_COLORS = {
  edge: 0x003070,
  mark: 0x0048a8,
  collar: 0x0088b0,
  rim: 0x5fe8ee,
  body: 0x22c0d4,
  facet: 0x9ff2f4
}
// The same gear made of light, during the charge.
const FLASH_COLORS = {
  edge: BLUE,
  mark: SKY,
  collar: CYAN,
  rim: CYAN,
  body: SILVER,
  facet: WHITE
}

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

/** Point on the ground, `along` the ray at `angle`, then to its `side`. */
const groundPoint = (
  { x, y }: Point,
  angle: number,
  along: number,
  side = 0
): Point => ({
  x: x + Math.cos(angle) * along - Math.sin(angle) * side,
  y:
    y +
    (Math.sin(angle) * along + Math.cos(angle) * side) *
      GROUND_EFFECT_HEIGHT_RATIO
})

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

/** Share of the turn that the clock hand has run `age` ms after the contact. */
const getSweep = (age: number) =>
  Quadratic.In(clamp01((age - DIAL_OPEN) / (DIAL_SWEPT - DIAL_OPEN)))

/** Notches passed by a gear: each one is a quick turn, then a pause. */
const getNotches = (count: number) =>
  Math.floor(count) + Cubic.Out(Math.min(1, (count % 1) * 2.5))

/** Light dragged by the clock hand: the faster it runs, the longer. */
function drawSweep(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  sweep: number,
  strength: number,
  colors: number[]
) {
  const hand = -Math.PI / 2 + sweep * TAU
  const comet = Math.min(sweep, 0.1 + 0.32 * sweep) * TAU * strength
  for (const [index, color] of colors.entries()) {
    const span = comet * [1, 0.62, 0.3][index]
    if (span <= 0.04) continue
    const steps = Math.max(2, Math.ceil(span * 6))
    fillPixelPolygon(
      graphics,
      [
        center,
        ...Array.from({ length: steps + 1 }, (_, step) =>
          polar(
            center,
            radius,
            hand - span * (1 - step / steps),
            GROUND_EFFECT_HEIGHT_RATIO
          )
        )
      ],
      color
    )
  }
}

/** Clock hand, which reaches past the rim, where no body hides it. */
function drawHand(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  sweep: number
) {
  const ratio = GROUND_EFFECT_HEIGHT_RATIO
  const angle = -Math.PI / 2 + sweep * TAU
  drawTick(graphics, center, 0, radius * 1.06, angle, 6, NIGHT, ratio)
  drawTick(graphics, center, 0, radius, angle, 3.5, WHITE, ratio)
  const tip = polar(center, radius * 1.02, angle, ratio)
  drawDisc(graphics, tip, 9, NIGHT)
  drawDisc(graphics, tip, 6, WHITE)
}

/**
 * Time Gear lying on the ground: six square teeth around a hexagonal hole. Its
 * six arrows and the six marks between them are the hours that the clock hand
 * lights when it runs over the gear (`sweep` above 0).
 */
function drawGear(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  rotation: number,
  { colors = GEAR_COLORS, hole = GEAR_HOLE, sweep = 0 } = {}
) {
  if (radius < 8) return
  const pitch = TAU / GEAR_TEETH
  const teeth = Array.from(
    { length: GEAR_TEETH },
    (_, index) => rotation - Math.PI / 2 + index * pitch
  )

  const fillBody = (inset: number, color: number, drop = 0) => {
    const from = { x: center.x, y: center.y + drop }
    const root = radius * GEAR_ROOT - inset
    const tip = radius - inset
    const half = Math.max(1, radius * GEAR_TOOTH - inset)
    const outline = teeth.flatMap((angle) => [
      groundPoint(from, angle, root, -half),
      groundPoint(from, angle, tip, -half),
      groundPoint(from, angle, tip, half),
      groundPoint(from, angle, root, half),
      groundPoint(from, angle + pitch / 2, root)
    ])
    // A seam joins the hole to the outline, in a single polygon.
    const rim = [...teeth, teeth[0]].map((angle) =>
      groundPoint(from, angle, radius * hole + inset)
    )
    fillPixelPolygon(
      graphics,
      [...outline, outline[0], ...rim.reverse(), outline[0]],
      color
    )
  }
  // Its edge gives the gear some thickness.
  fillBody(-3, colors.edge, 6)
  fillBody(-3, colors.edge)
  fillBody(0, colors.rim)
  fillBody(5, colors.body)
  if (hole > 0.4) return

  // Dark enough for the lit hours to stand out.
  drawSweep(graphics, center, radius * GEAR_ROOT, sweep, 1, [
    colors.collar,
    DEEP,
    colors.mark
  ])

  const engrave = (angle: number, shape: Shape, color: number) =>
    fillPixelPolygon(
      graphics,
      shape.map(([along, side]) =>
        groundPoint(center, angle, along * radius, side * radius)
      ),
      color
    )
  const bar = (from: number, to: number, half: number): Shape => [
    [from, -half],
    [to, -half],
    [to, half],
    [from, half]
  ]
  for (const [index, angle] of teeth.entries()) {
    const isLit = (hour: number) => sweep > 0 && sweep * 12 >= hour
    const between = angle + pitch / 2
    const passed = isLit(index * 2 + 1)
    engrave(between, bar(0.4, 0.7, 0.13), passed ? colors.mark : colors.facet)
    engrave(
      between,
      bar(0.46, 0.64, passed ? 0.05 : 0.035),
      passed ? WHITE : colors.mark
    )
    engrave(angle, bar(0.3, 0.7, 0.032), colors.edge)
    for (const [grow, color] of [
      [0.03, colors.edge],
      [0, isLit(index * 2) ? WHITE : colors.mark]
    ])
      engrave(
        angle,
        [
          [0.62 - grow, 0],
          [0.72, -0.09 - grow],
          [0.91 + grow, 0],
          [0.72, 0.09 + grow]
        ],
        color
      )
  }
  // Collar around the hole.
  for (const angle of teeth)
    for (const [inner, outer, color] of [
      [hole, 0.36, colors.edge],
      [hole + 0.03, 0.33, colors.collar]
    ])
      fillPixelPolygon(
        graphics,
        [
          groundPoint(center, angle, inner * radius),
          groundPoint(center, angle, outer * radius),
          groundPoint(center, angle + pitch, outer * radius),
          groundPoint(center, angle + pitch, inner * radius)
        ],
        color
      )
}

/**
 * Clock on the ground in the shape of the ornament of the Time Gears. Its hand
 * runs one full turn, faster and faster, and lights the rays that it passes.
 */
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
  const sweep = getSweep(age)
  const top = -Math.PI / 2
  const ring = radius * DIAL_RING
  // The rays shoot out of the ring.
  const reach = Cubic.Out(clamp01((age - 50) / DIAL_OPEN))

  // Time already run, lit behind the hand.
  if (sweep > 0) {
    const steps = Math.max(2, Math.ceil(sweep * 32))
    const sector = [new Phaser.Math.Vector2(center.x, center.y)]
    for (let step = 0; step <= steps; step++) {
      const { x, y } = polar(
        center,
        ring - 4,
        top + (step / steps) * sweep * TAU,
        ratio
      )
      sector.push(new Phaser.Math.Vector2(x, y))
    }
    graphics.fillStyle(BLUE, 0.45 * (1 - close))
    graphics.fillPoints(sector, true)
  }
  drawSweep(graphics, center, ring, sweep, 1 - close, [BLUE, SKY, CYAN])

  const hourAngle = (hour: number) => top + (hour / 12) * TAU
  const isLit = (hour: number) => sweep > 0 && sweep * 12 >= hour
  const pieces: { points: Point[]; lit: boolean }[] = []
  const addPiece = (hour: number, shape: Shape, lit = isLit(hour)) =>
    pieces.push({
      points: shape.map(([along, side]) =>
        groundPoint(
          center,
          hourAngle(hour),
          radius * Linear(Math.min(along, DIAL_RING), along, reach),
          radius * side * reach
        )
      ),
      lit
    })
  for (let hour = 1; hour < 12; hour += 2) addPiece(hour, TOOTH, false)
  for (const hour of DIAL_RAYS) addPiece(hour, RAY)
  for (const hour of DIAL_SPIKES) {
    const wing = [
      ...WING,
      ...WING.map(([turn, along]) => [-turn, along]).reverse()
    ]
    pieces.push({
      points: wing.map(([turn, along]) =>
        groundPoint(
          center,
          hourAngle(hour) + turn * reach,
          radius * Linear(DIAL_RING, along, reach)
        )
      ),
      lit: isLit(hour)
    })
    addPiece(hour, SPIKE)
  }

  const fillRing = (offset: number, thickness: number, color: number) =>
    fillPixelRing(
      graphics,
      center.x,
      center.y,
      ring + offset,
      (ring + offset) * ratio,
      thickness * (1 - close * 0.6),
      color
    )
  for (const { points } of pieces)
    for (const [x, y] of [
      [-2, 0],
      [2, 0],
      [0, -2],
      [0, 2]
    ])
      fillPixelPolygon(
        graphics,
        points.map((point) => ({ x: point.x + x, y: point.y + y })),
        NIGHT
      )
  fillRing(3, 12, NIGHT)
  for (const { points, lit } of pieces)
    fillPixelPolygon(graphics, points, lit ? WHITE : BLUE)
  fillRing(1, 8, BLUE)
  fillRing(0, 3, CYAN)

  if (close <= 0) drawHand(graphics, center, ring, sweep)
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
  const isSelf = hasAlly && targetX === positionX && targetY === positionY
  const dialRadius = Phaser.Math.Clamp(
    Math.abs(width),
    DIAL_RADIUS[0],
    DIAL_RADIUS[1]
  )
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

  function drawTimeGear(graphics: GameObjects.Graphics, elapsed: number) {
    const center = casterAnchors
    const sweep = getSweep(elapsed - contact)
    const wait = clamp01(
      (elapsed - launch + GEAR_FLASH) / (FLIGHT + DIAL_OPEN + GEAR_FLASH)
    )
    // The gear drives the clock of the ally. On Dialga itself it is the clock
    // face: it stops with a tooth at noon, and the hand runs over it.
    const rotation =
      GEAR_NOTCH *
      (getNotches(wait * GEAR_WAIT) -
        GEAR_WAIT +
        (isSelf ? 0 : getNotches(sweep * 12)))

    // Its light closes in from the rim, then gathers into the real gear.
    if (elapsed < launch) {
      const flash = 1 - (launch - elapsed) / GEAR_FLASH
      if (flash <= 0) return
      const radius = GEAR_RADIUS * Linear(1, 0.3, Cubic.In(flash))
      const hole = Linear(0.78, GEAR_HOLE, Cubic.Out(clamp01(flash * 2)))
      drawGear(graphics, center, radius, rotation, {
        colors: FLASH_COLORS,
        hole
      })
      return
    }
    const open = Linear(
      0.3,
      1,
      Cubic.Out(clamp01((elapsed - launch) / GEAR_OPEN))
    )
    const close = Quadratic.In(
      clamp01((elapsed - contact - DIAL_CLOSED + GEAR_CLOSE) / GEAR_CLOSE)
    )
    const radius = GEAR_RADIUS * open * (1 - close)
    drawGear(graphics, center, radius, rotation, { sweep: isSelf ? sweep : 0 })
    if (isSelf && sweep > 0 && close <= 0)
      drawHand(graphics, center, radius * GEAR_ROOT, sweep)
  }

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: hasAlly ? contact + AFTERMATH : contact + DIAL_CLOSED,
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
      drawTimeGear(ground, elapsed)
      if (elapsed < launch) {
        drawCharge(front, mouth, elapsed)
        return
      }
      launchPoint = mouth
      if (!hasAlly) return

      const age = elapsed - contact
      if (!isSelf) drawDial(ground, allyAnchors, dialRadius, age)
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
