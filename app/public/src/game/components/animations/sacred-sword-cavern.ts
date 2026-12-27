import Phaser, { type GameObjects } from "phaser"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import {
  Orientation,
  OrientationFlip,
  PokemonActionState
} from "../../../../../types/enum/Game"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import {
  OrientationArray,
  OrientationVector
} from "../../../../../utils/orientation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonRims,
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getPokemonAnchors,
  getSpriteFrameTimes,
  interpolateColor,
  isBoardCell,
  syncPokemonRims
} from "./helpers"
import {
  createBurst,
  createShards,
  drawBurst,
  drawCut,
  drawShard,
  type Point,
  syncCutTint,
  vector
} from "./sacred-sword-marks"

const { FloatBetween, Linear } = Phaser.Math
const { Easing } = Phaser.Math

// Guard, in ms from the cast: the outline and the blade last until the slash,
// or fade on their own shortly after the time it should have come.
const { effectDuration: GUARD_DURATION } =
  AbilityConfigs[Ability.SACRED_SWORD_CAVERN]
const GUARD_LATE_SLASH = 150
const GUARD_FADE = 250
const RIM_IN = 180
const RIM_OUT = 160
const RIM_PULSE = 900
const BLADE_START = 260
const BLADE_POP = 140
const GUARD_BLADE_MIN = 24
const GUARD_BLADE = 66
const GUARD_BLADE_WIDTH = 15

// Taunt: Terrakion's Attack animation at natural speed, total and landing frame.
const ATTACK_DURATION = 30 * DURATION_UNIT_MS
const LANDING_TIME = 11 * DURATION_UNIT_MS
const WAVE_LIFE = 340
const WAVE_RADIUS = 138
const WAVE_THICKNESS = 20
const CHIP_LIFE = 320
/** From the center of the caster to its shadow when it stands on its cell. */
const GROUND_OFFSET = 13

// Slash, in ms from its own event (its damage). Terrakion's Strike animation
// swings its head at 278 ms, played twice as fast.
const STRIKE_TIME_SCALE = 2
const SWEEP_START = (10 * DURATION_UNIT_MS) / STRIKE_TIME_SCALE
const SWEEP = 130
const SWEEP_TAIL = 120
/** Half of the 90° cone, and what the blade sweeps past each of its sides. */
const HALF_CONE = Math.PI / 4
const SWEEP_MARGIN = 0.14
/** Past the second cell, to reach the enemies in the corners of the cone. */
const SWEEP_RADIUS = 246
const SWEEP_SPAN = 1.2
const SWEEP_THICKNESS = 54
const BLADE_WIDTH = 26
/** The blade shortens as the head draws back, then shoots out for the sweep. */
const DRAW_END = 75
const DRAWN_BLADE = 26
export const SACRED_SWORD_CAVERN_SLASH_DURATION = 740

const WHITE = 0xffffff
const CREAM = 0xfff6cf
const YELLOW = 0xffe45e
const GOLD = 0xffc22e
const ORANGE = 0xff8a1f
const RED = 0xf0402c
const RIM = 0x8a2416
const CUT_STYLE = {
  width: 12,
  rim: RIM,
  colors: [ORANGE, YELLOW, WHITE],
  arc: CREAM
} as const
const BURST_COLORS = [ORANGE, YELLOW, WHITE] as const
const ORANGE_SPLINTER = [RIM, ORANGE, CREAM] as const
const YELLOW_SPLINTER = [RIM, YELLOW, CREAM] as const
const STONE = { rim: 0x3a2a20, fill: 0x927f6c, light: 0xd3c2a8 }

/** The blade from its base to its tip, white-yellow, then orange, then red. */
const BLADE_STOPS = [
  [0, CREAM],
  [0.24, YELLOW],
  [0.5, ORANGE],
  [0.85, RED]
] as const

/** Below 1, the blade keeps its width further toward its tip. */
const BLADE_TAPER = 0.72

const GUARD_RIMS = [
  { tint: ORANGE, radius: 6, alpha: 0.45 },
  { tint: YELLOW, radius: 3.5, alpha: 0.95 }
] as const

function getBladeColor(share: number) {
  const next = BLADE_STOPS.findIndex(([stop]) => stop >= share)
  if (next < 0) return RED
  if (next === 0) return CREAM
  const [from, start] = BLADE_STOPS[next - 1]
  const [to, end] = BLADE_STOPS[next]
  return interpolateColor(start, end, (share - from) / (to - from))
}

type Pose = "raised" | "lowered" | "reared" | "drawn" | "struck" | "swung"

/** Pose drawn by each frame of Terrakion's animations; raised in the others. */
const POSES: Readonly<Record<string, readonly (readonly [Pose, number])[]>> = {
  Idle: [
    ["raised", 1],
    ["lowered", 7]
  ],
  Attack: [
    ["raised", 1],
    ["reared", 3],
    ["lowered", 8]
  ],
  Strike: [
    ["lowered", 1],
    ["drawn", 2],
    ["lowered", 1],
    ["struck", 1],
    ["swung", 6]
  ],
  Hop: [
    ["raised", 1],
    ["reared", 4],
    ["raised", 1],
    ["lowered", 4]
  ],
  RearUp: [
    ["lowered", 3],
    ["raised", 1],
    ["reared", 99]
  ]
}

/**
 * Terrakion's forehead, between its horns, from the top left of the trimmed frame
 * in source pixels, then the direction of its head when it is turned away from
 * its body: facing down, down-right, right, up-right and up (others mirrored).
 */
const FOREHEAD: Readonly<
  Record<Pose, readonly (readonly [x: number, y: number, head?: number])[]>
> = {
  raised: [
    [12, 13],
    [26, 11],
    [30, 8],
    [26, 6],
    [10, 3]
  ],
  lowered: [
    [15, 20],
    [29, 17],
    [33, 10],
    [27, 6],
    [13, 4]
  ],
  reared: [
    [15, 5],
    [20, 6],
    [24, 6],
    [17, 4],
    [13, 3]
  ],
  drawn: [
    [6, 16, 7],
    [15, 20, 0],
    [29, 17, 1],
    [13, 4, 4],
    [27, 6, 3]
  ],
  // The box of this frame also holds the swipe drawn by the sprite.
  struck: [
    [19, 10, 1],
    [36, 7, 2],
    [33, 5, 3],
    [33, 9, 2],
    [13, 6, 5]
  ],
  swung: [
    [19, 10, 1],
    [36, 7, 2],
    [33, 5, 3],
    [33, 6, 2],
    [13, 3, 5]
  ]
}

/** Forward lean of the blade in each pose, in radians. */
const LEAN: Readonly<Record<Pose, number>> = {
  raised: 0,
  lowered: 0.28,
  reared: -0.22,
  drawn: 0.4,
  struck: 0.4,
  swung: 0.3
}

/** Screen direction of an index of `OrientationArray`: 0 is down, 2 is right. */
const getDirectionAngle = (direction: number) =>
  Math.PI / 2 - (direction * Math.PI) / 4

/** Blade held over the head, leaning toward the side it faces. */
function getGuardAngle(direction: number, lean: number) {
  const side = Math.cos(getDirectionAngle(direction))
  const forward = Math.abs(side) < 0.1 ? 0.22 : side * 0.62
  return -Math.PI / 2 + forward + Math.sign(forward) * lean
}

/** Forehead of the caster in world coordinates, and the angle of its raised blade. */
function getHead(pokemon: PokemonSprite | undefined, fallback: Point) {
  const sprite = pokemon?.active ? pokemon.sprite : undefined
  if (sprite?.active && sprite.texture.key === PkmIndex[Pkm.TERRAKION]) {
    const match = /\/(\w+)\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
    if (match) {
      const direction = Number(match[2])
      const mirrored = direction > 4
      let frame = Number(match[3])
      const pose =
        POSES[match[1]]?.find(([, count]) => {
          frame -= count
          return frame < 0
        })?.[0] ?? "raised"
      const side = mirrored ? 8 - direction : direction
      const [x, y, head = side] = FOREHEAD[pose][side]
      const { frame: box } = sprite
      const point = sprite
        .getWorldTransformMatrix()
        .transformPoint(
          box.x + (mirrored ? box.width - x : x) - sprite.displayOriginX,
          box.y + y - sprite.displayOriginY
        )
      const facing = mirrored ? (8 - head) % 8 : head
      return {
        x: point.x,
        y: point.y,
        angle: getGuardAngle(facing, LEAN[pose]),
        behind: direction >= 3 && direction <= 5
      }
    }
  }
  const anchors = getPokemonAnchors(pokemon, fallback)
  return {
    x: anchors.x,
    y: anchors.top + 10,
    angle: -Math.PI / 2 + 0.22,
    behind: false
  }
}

/**
 * Sword of light from `from`, wide near its base: a gold halo around a body going
 * from white to red over `fullLength`, so that a growing blade reddens.
 */
function drawBlade(
  graphics: GameObjects.Graphics,
  from: Point,
  angle: number,
  length: number,
  width: number,
  fullLength = length
) {
  if (length < 4 || width < 1) return
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const at = (along: number, across: number) =>
    vector(
      from.x + cos * along - sin * across,
      from.y + sin * along + cos * across
    )
  const halfAt = (share: number) =>
    (width / 2) *
    (share < 0.16
      ? 0.5 + (0.5 * share) / 0.16
      : ((1 - share) / 0.84) ** BLADE_TAPER)
  const slices = Math.max(6, Math.round(length / 9))
  const shares = Array.from({ length: slices + 1 }, (_, i) => i / slices)
  const outline = (color: number, grow: number) => {
    const side = (sign: number) =>
      shares
        .slice(0, -1)
        .map((share) => at(length * share, sign * (halfAt(share) + grow)))
    graphics
      .fillStyle(color, 1)
      .fillPoints(
        [...side(-1), at(length + grow * 2, 0), ...side(1).reverse()],
        true
      )
  }
  outline(RIM, 3.5)
  outline(GOLD, 2)
  for (let i = 0; i < slices; i++) {
    const a = i / slices
    const b = (i + 1) / slices
    graphics
      .fillStyle(getBladeColor(((a + b) / 2) * (length / fullLength)), 1)
      .fillPoints(
        [
          at(length * a, -halfAt(a)),
          at(length * b, -halfAt(b)),
          at(length * b, halfAt(b)),
          at(length * a, halfAt(a))
        ],
        true
      )
  }
  // White-hot core, fading into the body before the middle of the blade.
  graphics
    .fillStyle(WHITE, 1)
    .fillPoints(
      [
        at(0, -width * 0.16),
        at(length * 0.16, -width * 0.22),
        at(length * 0.62, 0),
        at(length * 0.16, width * 0.22),
        at(0, width * 0.16)
      ],
      true
    )
}

/** Guard of each caster's last cast, put out by the slash that ends it. */
const guards = new WeakMap<PokemonSprite, { out: boolean }>()

/**
 * Until the slash, the caster is outlined in gold and a blade of light grows from
 * its forehead, following its head.
 */
function addGuard(
  { scene, delay = 0 }: AbilityAnimationArgs,
  caster: PokemonSprite
) {
  const previous = guards.get(caster)
  const guard = { out: false }
  guards.set(caster, guard)

  const cell = { x: caster.x, y: caster.y }
  const fadeStart = GUARD_DURATION + GUARD_LATE_SLASH
  const companions: { destroy(): unknown }[] = []
  let outAt: number | undefined

  const [behind, front] = addProceduralEffect(scene, {
    // Both layers are moved into the caster's container below.
    depths: [DEPTH.ABILITY_BELOW_POKEMON, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: fadeStart + GUARD_FADE,
    delay,
    companions,
    onUpdate: (t) => {
      if (!caster.active) return
      if (previous) previous.out = true
      if (guard.out) outAt ??= t
      const left =
        outAt === undefined
          ? 1 - clamp01((t - fadeStart) / GUARD_FADE)
          : 1 - clamp01((t - outAt) / RIM_OUT)
      const pulse = Math.sin((t / RIM_PULSE) * Math.PI * 2)
      syncPokemonRims(
        rims,
        caster.sprite,
        clamp01(t / RIM_IN) * left * caster.sprite.alpha,
        (rim) => rim.radius * (1 + 0.16 * pulse)
      )
      if (outAt === undefined) drawGuardBlade(t, left)
      else if (left <= 0) behind.destroy()
    }
  })
  const index = caster.getIndex(caster.sprite)
  caster.addAt(behind, index)
  caster.addAt(front, index + 2)
  const rims = addPokemonRims(scene, caster, GUARD_RIMS)
  for (const { overlay } of rims) if (overlay) companions.push(overlay)

  function drawGuardBlade(t: number, left: number) {
    const pop = clamp01((t - BLADE_START) / BLADE_POP)
    if (pop <= 0) return
    const charge = clamp01((t - BLADE_START) / (GUARD_DURATION - BLADE_START))
    const length = Linear(GUARD_BLADE_MIN, GUARD_BLADE, charge)
    const head = getHead(caster, cell)
    const from = caster.getWorldTransformMatrix().applyInverse(head.x, head.y)
    drawBlade(
      head.behind ? behind : front,
      from,
      head.angle,
      length * Easing.Back.Out(pop) * left,
      GUARD_BLADE_WIDTH * (0.72 + 0.28 * charge) * left,
      GUARD_BLADE
    )
  }
}

/** Taunt: a gold wave leaves the hooves as they land, with a few stone chips. */
function addTauntWave(
  { scene, delay = 0 }: AbilityAnimationArgs,
  caster: PokemonSprite | undefined,
  cell: Point
) {
  const landing =
    getSpriteFrameTimes(caster, Ability.SACRED_SWORD_CAVERN, ATTACK_DURATION, [
      LANDING_TIME
    ])[0] -
    1000 / 60
  const chips = Array.from({ length: 9 }, (_, i) => ({
    angle: ((i + FloatBetween(-0.3, 0.3)) / 9) * Math.PI * 2,
    start: FloatBetween(0, 25),
    from: FloatBetween(26, 34),
    reach: FloatBetween(62, 92),
    height: FloatBetween(18, 34),
    size: FloatBetween(6, 9),
    spin: FloatBetween(-5, 5),
    corners: Array.from({ length: 5 }, () => FloatBetween(0.7, 1.1))
  }))
  let origin: Point | undefined

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: landing + Math.max(WAVE_LIFE, CHIP_LIFE + 25),
    delay,
    onUpdate: (elapsed) => {
      const t = elapsed - landing
      if (t < 0) return
      if (!origin) {
        // Not its shadow: on a recast, the early slash has thrown the caster forward.
        const { x, y } = caster?.active ? caster : cell
        origin = { x, y: y + GROUND_OFFSET }
      }
      drawWave(origin, t / WAVE_LIFE)
      drawChips(origin, t)
    }
  })

  function drawWave({ x, y }: Point, p: number) {
    if (p >= 1) return
    const radius = Linear(26, WAVE_RADIUS, Easing.Quadratic.Out(p))
    const thickness = WAVE_THICKNESS * (1 - Easing.Quadratic.In(p))
    const band = (color: number, outer: number, inner: number) => {
      const steps = 44
      const contour = (r: number) =>
        Array.from({ length: steps + 1 }, (_, i) => {
          const angle = (i / steps) * Math.PI * 2
          return vector(
            x + Math.cos(angle) * r,
            y + Math.sin(angle) * r * GROUND_EFFECT_HEIGHT_RATIO
          )
        })
      ground
        .fillStyle(color, 1)
        .fillPoints(
          [...contour(outer), ...contour(Math.max(0, inner)).reverse()],
          true
        )
    }
    band(RIM, radius + 2.5, radius - thickness - 2.5)
    band(ORANGE, radius, radius - thickness)
    band(YELLOW, radius, radius - thickness * 0.66)
    band(CREAM, radius - thickness * 0.1, radius - thickness * 0.36)
  }

  function drawChips({ x, y }: Point, t: number) {
    for (const chip of chips) {
      const p = (t - chip.start) / CHIP_LIFE
      if (p < 0 || p >= 1) continue
      const radius = Linear(chip.from, chip.reach, Easing.Quadratic.Out(p))
      const center = {
        x: x + Math.cos(chip.angle) * radius,
        y:
          y +
          Math.sin(chip.angle) * radius * GROUND_EFFECT_HEIGHT_RATIO -
          chip.height * 4 * p * (1 - p)
      }
      const size = chip.size * (1 - Easing.Cubic.In(p))
      const layer = Math.sin(chip.angle) < 0 ? back : front
      const stone = (color: number, scale: number, grow: number, dy: number) =>
        layer.fillStyle(color, 1).fillPoints(
          chip.corners.map((corner, i) => {
            const angle = (i / 5) * Math.PI * 2 + chip.spin * p
            const r = size * corner * scale + grow
            return vector(
              center.x + Math.cos(angle) * r,
              center.y + Math.sin(angle) * r + dy
            )
          }),
          true
        )
      stone(STONE.rim, 1, 2, 0)
      stone(STONE.fill, 1, 0, 0)
      stone(STONE.light, 0.5, 0, -size * 0.3)
    }
  }
}

/** The caster lands to taunt its neighbors, then stands guard until the slash. */
function castAnimation(args: AbilityAnimationArgs) {
  const { pokemonsOnBoard, positionX, positionY, flip } = args
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const [x, y] = transformEntityCoordinates(positionX, positionY, flip)
  if (caster) addGuard(args, caster)
  addTauntWave(args, caster, { x, y })
}

/** Swings the caster's head toward the cone, over any animation it is playing. */
function playStrike(
  { scene, flip }: AbilityAnimationArgs,
  caster: PokemonSprite,
  orientation: Orientation
) {
  const manager = scene.animationManager
  if (!manager) return
  const facing = caster.orientation
  caster.animationLocked = false
  // The simulation owns the orientation: it may not have been synced yet.
  caster.orientation = orientation
  manager.play(
    caster,
    manager.convertPokemonActionStateToAnimationType(
      PokemonActionState.ATTACK,
      caster
    ),
    { flip, lock: true, repeat: 0, timeScale: STRIKE_TIME_SCALE }
  )
  caster.orientation = facing
}

/**
 * The blade of the guard stretches over two cells and sweeps the cone in front of
 * the caster: each enemy hit is cut as the blade passes it.
 */
function slashAnimation(args: AbilityAnimationArgs) {
  const { scene, pokemonsOnBoard, positionX, positionY, flip } = args
  const { data, delay = 0 } = args
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const guard = caster && guards.get(caster)
  const orientation = OrientationVector[args.orientation]
    ? args.orientation
    : Orientation.RIGHT
  if (caster) playStrike(args, caster, orientation)

  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const cell = { x: cellX, y: cellY }
  const direction = OrientationArray.indexOf(
    flip ? OrientationFlip[orientation] : orientation
  )
  const aim = getDirectionAngle(direction)
  // The way the head swings in the caster's Strike animation.
  const turn = [3, 6, 7].includes(direction) ? 1 : -1
  const from = aim - turn * (HALF_CONE + SWEEP_MARGIN)
  const sweepAngle = (HALF_CONE + SWEEP_MARGIN) * 2
  const anchors = getPokemonAnchors(caster, cell)
  const origin = { x: cellX, y: anchors.center }
  const pointAt = (angle: number) => ({
    x: origin.x + Math.cos(angle) * SWEEP_RADIUS,
    y: origin.y + Math.sin(angle) * SWEEP_RADIUS
  })

  const cells = getImpactCells(data)
  const size = Phaser.Math.Clamp(1 - (cells.length - 3) * 0.07, 0.7, 1)
  const victims = cells.map(({ x, y }) => {
    const target = findPokemonAt(pokemonsOnBoard, x, y)
    const [tx, ty] = transformEntityCoordinates(x, y, flip)
    const body = getPokemonAnchors(target, { x: tx, y: ty })
    const toTarget = Math.atan2(ty - cellY, tx - cellX)
    const center = { x: body.x, y: body.center + 2 }
    // Along the blade's path at this enemy.
    const along = toTarget + (turn * Math.PI) / 2
    return {
      target,
      center,
      /** Set when the blade reaches the enemy. */
      cutAt: undefined as number | undefined,
      overlay: addPokemonTintOverlay(scene, target, YELLOW),
      cut: { center, angle: along, length: 92 * size, bow: -turn },
      burst: createBurst(center, 24 * size, along),
      shards: createShards(
        center,
        along,
        cells.length > 4 ? 3 : 6,
        size * 1.1,
        ORANGE_SPLINTER,
        YELLOW_SPLINTER
      )
    }
  })

  const [front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: SACRED_SWORD_CAVERN_SLASH_DURATION,
    delay,
    companions: victims.map(({ overlay }) => overlay),
    onUpdate: (t) => {
      // The guard has already drawn its blade in the frame that puts it out.
      const takesOver = guard?.out === false
      if (guard) guard.out = true
      const head = getHead(caster, cell)
      drawCrescent(t - SWEEP_START, head)
      if (!takesOver) drawSword(t, head)
      for (const victim of victims) {
        if (victim.cutAt === undefined && isReached(victim.center, t, head)) {
          // A frame old, to be seen as the blade passes.
          victim.cutAt = t - 1000 / 60
        }
      }
      const cut = victims.map((victim) => ({
        ...victim,
        age: t - (victim.cutAt ?? t + 1)
      }))
      for (const { overlay, target, age, cut: mark } of cut) {
        syncCutTint(overlay, target, age)
        drawCut(front, mark, age, CUT_STYLE)
      }
      for (const { burst, age } of cut) {
        drawBurst(front, burst, age, BURST_COLORS)
      }
      for (const { shards, age } of cut) {
        for (const shard of shards) drawShard(front, shard, age)
      }
    }
  })

  /** Tip of the blade `t` ms after the event, waiting at the start of the sweep. */
  function getTip(t: number) {
    return pointAt(
      from + turn * sweepAngle * clamp01((t - SWEEP_START) / SWEEP)
    )
  }

  function isReached(center: Point, t: number, head: Point) {
    if (t < SWEEP_START) return false
    if (t >= SWEEP_START + SWEEP) return true
    const tip = getTip(t)
    const passed =
      Math.atan2(tip.y - head.y, tip.x - head.x) -
      Math.atan2(center.y - head.y, center.x - head.x)
    return Phaser.Math.Angle.Wrap(passed) * turn >= 0
  }

  /** The guard's blade is drawn back, shoots out, sweeps the cone, then goes out. */
  function drawSword(t: number, head: ReturnType<typeof getHead>) {
    const out = clamp01((t - SWEEP_START - SWEEP) / 60)
    if (out >= 1) return
    const back = Easing.Quadratic.InOut(clamp01(t / DRAW_END))
    const shot = Easing.Cubic.In(
      clamp01((t - DRAW_END) / (SWEEP_START - DRAW_END))
    )
    const tip = getTip(t)
    const toTip = Math.atan2(tip.y - head.y, tip.x - head.x)
    const reach = Math.hypot(tip.x - head.x, tip.y - head.y)
    drawBlade(
      front,
      head,
      head.angle + Phaser.Math.Angle.Wrap(toTip - head.angle) * back,
      Linear(Linear(GUARD_BLADE, DRAWN_BLADE, back), reach, shot) *
        (1 - out * 0.7),
      Linear(GUARD_BLADE_WIDTH, BLADE_WIDTH, shot) * (1 - out)
    )
  }

  /** Wake of the blade over the cone, red along its tip and white inside. */
  function drawCrescent(t: number, hub: Point) {
    const closing = clamp01((t - SWEEP) / SWEEP_TAIL)
    if (t <= 0 || closing >= 1) return
    const swept = sweepAngle * clamp01(t / SWEEP)
    const span = Math.min(SWEEP_SPAN, swept) * (1 - closing)
    const wide = SWEEP_THICKNESS * (1 - closing ** 2)
    // Cut along the blade while it sweeps, then pointed at both ends.
    const point = clamp01(closing * 3)
    const steps = 22
    const edge = (depth: number, grow: number) =>
      Array.from({ length: steps + 1 }, (_, i) => {
        const f = i / steps
        const tip = pointAt(from + turn * (swept - span * (1 - f)))
        const length = Math.hypot(hub.x - tip.x, hub.y - tip.y)
        const inset =
          (depth * wide * f ** 0.8 * (1 - point * f ** 4) + grow) / length
        return vector(
          tip.x + (hub.x - tip.x) * inset,
          tip.y + (hub.y - tip.y) * inset
        )
      })
    const band = (color: number, start: number, end: number, grow = 0) =>
      front
        .fillStyle(color, 1)
        .fillPoints([...edge(start, -grow), ...edge(end, grow).reverse()], true)
    band(RIM, 0, 1, 2.5)
    band(RED, 0, 0.36)
    band(ORANGE, 0.3, 0.6)
    band(YELLOW, 0.56, 0.84)
    band(WHITE, 0.8, 1)
  }
}

/** Sacred Sword of the Caverns: the taunt and guard of a cast, or its slash. */
export const sacredSwordCavernAnimation: AbilityAnimation = (args) => {
  if (!isBoardCell(args.positionX, args.positionY)) return
  if (args.data?.slash) slashAnimation(args)
  else castAnimation(args)
}
