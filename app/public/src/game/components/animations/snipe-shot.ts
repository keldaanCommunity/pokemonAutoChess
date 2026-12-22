import Phaser from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  findPokemonAt,
  getImpactCells,
  getPokemonAnchors,
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Damage is applied at the cast; the shot leaves on the sprite's firing frame.
// Flight time to the farthest target: the longest one, then per px below it.
const FLIGHT_DURATION = 120
const MIN_FLIGHT_DURATION = 50
const FLIGHT_PER_PIXEL = 0.3
const SPLASH_DURATION = 460
const SPLASH_GROW = 80
// Time a frond takes to leave the center once the splash has read at full size.
const FROND_OPEN = 230
const FLASH = { hold: 70, end: 130, radius: 51 }
const TINT = { peak: 50, hold: 90, end: 280, alpha: 0.6 }
const WAKE_LIFETIME = 300
const TWEEN_LAG = 1000 / 60
// Without a known sprite: firing time in ms.
const DEFAULT_FIRE = 200

// Sizes, here and in the flash, are those of a 3-star caster.
const STAR_SCALES = [0.5, 0.7, 1]
const BOLT_LENGTH = 122
const BOLT_HALF = 19
const WAKE_STEP = 20
const SPLASH_REACH = 49
const MUZZLE_REACH = 35

const EDGE = 0x1560d4
const BODY = 0x38c6f4
const LIGHT = 0x9cecff
const WHITE = 0xffffff

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/**
 * Where the shot leaves each caster in its firing pose, per sprite direction
 * (the `Anim/<d>/` of the frame name), in source pixels: Inteleon's fingertip,
 * the mouth of the others. `fire` and `duration` are the start of that pose and
 * the length of the Shoot animation, in `durations.json` units.
 */
type Shooter = {
  fire: number
  duration: number
  tips: readonly (readonly [number, number])[]
}
const SHOOTERS: Record<string, Shooter> = {
  [PkmIndex[Pkm.SOBBLE]]: {
    fire: 10,
    duration: 32,
    tips: [
      [16, 21],
      [23, 20],
      [26, 19],
      [25, 15],
      [16, 10],
      [7, 15],
      [5, 19],
      [8, 20]
    ]
  },
  [PkmIndex[Pkm.DRIZZILE]]: {
    fire: 10,
    duration: 24,
    tips: [
      [20, 26],
      [32, 22],
      [34, 18],
      [33, 13],
      [20, 9],
      [7, 14],
      [4, 18],
      [6, 22]
    ]
  },
  [PkmIndex[Pkm.INTELEON]]: {
    fire: 11,
    duration: 27,
    tips: [
      [29, 29],
      [41, 39],
      [46, 22],
      [43, 9],
      [30, 10],
      [5, 9],
      [1, 22],
      [7, 39]
    ]
  }
}

function getShooter(caster: PokemonSprite | undefined) {
  return SHOOTERS[caster?.sprite?.texture.key ?? ""]
}

/**
 * World position of the caster's fingertip or mouth, or undefined for another
 * sprite or when it faces away from the aim (the shot goes to the farthest
 * enemy, the caster faces the one it attacks).
 */
function getShooterTip(caster: PokemonSprite | undefined, aim: number) {
  const sprite = caster?.sprite
  const shooter = getShooter(caster)
  if (!sprite?.active || !shooter) return undefined
  const match = /\/Anim\/(\d)\//.exec(String(sprite.frame.name))
  if (!match) return undefined
  const direction = Number(match[1])
  const facing = Math.PI / 2 - (direction * Math.PI) / 4
  if (Math.abs(Phaser.Math.Angle.Wrap(facing - aim)) > 1) return undefined
  const [x, y] = shooter.tips[direction]
  return sprite
    .getWorldTransformMatrix()
    .transformPoint(
      x + 0.5 - sprite.displayOriginX,
      y + 0.5 - sprite.displayOriginY
    )
}

/** Water drop with a round head at `x, y` and a tail pointing backward. */
function drawTear(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  length: number,
  half: number,
  color: number
) {
  const points = [
    new Phaser.Math.Vector2(
      x - Math.cos(angle) * length,
      y - Math.sin(angle) * length
    )
  ]
  for (let step = 0; step <= 6; step++) {
    const theta = angle - Math.PI / 2 + (step / 6) * Math.PI
    points.push(
      new Phaser.Math.Vector2(
        x + Math.cos(theta) * half,
        y + Math.sin(theta) * half
      )
    )
  }
  graphics.fillStyle(color, 1)
  graphics.fillPoints(points, true)
}

type Tear = {
  x: number
  y: number
  angle: number
  length: number
  half: number
}

/** Drops sharing one outline, so those that overlap merge into one splash. */
function drawTears(graphics: Phaser.GameObjects.Graphics, tears: Tear[]) {
  const visible = tears.filter((tear) => tear.half > 1.6)
  for (const { x, y, angle, length, half } of visible)
    drawTear(graphics, x, y, angle, length + 4, half + 2, EDGE)
  for (const { x, y, angle, length, half } of visible)
    drawTear(graphics, x, y, angle, length, half, BODY)
  for (const { x, y, angle, length, half } of visible)
    drawTear(graphics, x, y, angle, length * 0.45, half * 0.62, LIGHT)
  for (const { x, y, angle, length, half } of visible) {
    if (half < 3) continue
    drawTear(graphics, x, y, angle, length * 0.3, half * 0.34, WHITE)
  }
}

type Splash = {
  core: number
  fronds: {
    angle: number
    lean: number
    reach: number
    half: number
    open: number
  }[]
  drops: {
    angle: number
    speed: number
    half: number
    start: number
    lifetime: number
  }[]
}

/** Uneven splash thrown forward along `aim`, within `spread` of it. */
function makeSplash(
  aim: number,
  reach: number,
  spread: number,
  frondCount: number,
  dropCount: number
): Splash {
  const forward = (angle: number) => 0.76 + 0.24 * Math.cos(angle)
  return {
    core: reach * 0.46,
    fronds: Array.from({ length: frondCount }, (_, index) => {
      const angle = ((index + random(0, 1)) / frondCount) * spread * 2 - spread
      // Even widths and lengths would read as petals.
      const size = random(0, 1)
      return {
        angle: aim + angle,
        lean: random(-0.4, 0.4),
        reach: reach * forward(angle) * (0.55 + 0.45 * size),
        half: reach * (0.1 + 0.13 * size) * random(0.85, 1.15),
        open: random(60, 130)
      }
    }),
    drops: Array.from({ length: dropCount }, (_, index) => {
      const angle = ((index + random(0, 1)) / dropCount) * spread * 2 - spread
      return {
        angle: aim + angle,
        speed: reach * forward(angle) * random(1.1, 1.6),
        half: random(3, 5),
        start: random(0, 60),
        lifetime: random(300, 390)
      }
    })
  }
}

function drawSplash(
  graphics: Phaser.GameObjects.Graphics,
  { x, y }: Point,
  splash: Splash,
  age: number
) {
  if (age < 0 || age >= SPLASH_DURATION) return
  const grow = Phaser.Math.Easing.Cubic.Out(clamp01((age + 16) / SPLASH_GROW))
  const fronds = splash.fronds.map((frond) => {
    const open = clamp01((age - frond.open) / FROND_OPEN)
    const distance = frond.reach * grow * (1 + open * 0.25)
    return {
      x: x + Math.cos(frond.angle) * distance,
      y: y + Math.sin(frond.angle) * distance + open * open * 14,
      angle: frond.angle + frond.lean * (0.4 + open * 0.6),
      // The tail leaves the center, then catches up with the head.
      length: distance * (1 - open * 0.75),
      half: frond.half * (0.6 + grow * 0.4) * (1 - open * open)
    }
  })
  const drops = splash.drops.flatMap((drop) => {
    const life = (age - drop.start) / drop.lifetime
    if (life <= 0 || life >= 1) return []
    const travel = Phaser.Math.Easing.Quadratic.Out(life) * drop.speed
    const vx = Math.cos(drop.angle) * drop.speed * 2 * (1 - life)
    const vy = Math.sin(drop.angle) * drop.speed * 2 * (1 - life) + 72 * life
    return [
      {
        x: x + Math.cos(drop.angle) * travel,
        y: y + Math.sin(drop.angle) * travel + 36 * life * life,
        angle: Math.atan2(vy, vx),
        length: drop.half * 2.4,
        half: drop.half * (1 - life * life * life)
      }
    ]
  })
  const core = {
    x,
    y,
    angle: 0,
    length: 0,
    half: splash.core * grow * (1 - clamp01((age - 70) / 110))
  }
  drawTears(graphics, [...drops, core, ...fronds])
}

/** Thin four-point glint with short diagonal points. */
function drawGlint(
  graphics: Phaser.GameObjects.Graphics,
  { x, y }: Point,
  size: number
) {
  const spike = (angle: number, length: number, half: number) => {
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    graphics.fillTriangle(
      x + dx * length,
      y + dy * length,
      x - dy * half,
      y + dx * half,
      x + dy * half,
      y - dx * half
    )
  }
  for (const [color, grow] of [
    [BODY, 2],
    [WHITE, 0]
  ]) {
    graphics.fillStyle(color, 1)
    for (let index = 0; index < 4; index++) {
      const angle = (index * Math.PI) / 2
      spike(angle, size * (index % 2 ? 1 : 0.8) + grow * 2, size * 0.14 + grow)
      spike(angle + Math.PI / 4, size * 0.4 + grow, size * 0.1 + grow)
    }
  }
}

/** Uneven spikes of a burst thrown forward along `aim`, as angle and reach. */
function makeSpikes(aim: number) {
  const count = 9
  return Array.from({ length: count }, (_, index) => {
    const angle = ((index + random(-0.25, 0.25)) / count) * Math.PI * 2
    return {
      angle: aim + angle,
      reach: (0.8 + 0.2 * Math.cos(angle)) * random(0.65, 1)
    }
  })
}

/** Pale disc under a white burst, at full strength then shrinking. */
function drawFlash(
  graphics: Phaser.GameObjects.Graphics,
  { x, y }: Point,
  spikes: { angle: number; reach: number }[],
  radius: number,
  age: number
) {
  if (age < 0 || age >= FLASH.end) return
  const size =
    radius * (1 - clamp01((age - FLASH.hold) / (FLASH.end - FLASH.hold)))
  graphics.fillStyle(LIGHT, 1)
  graphics.fillCircle(x, y, size * 0.52)
  graphics.fillStyle(WHITE, 1)
  graphics.fillCircle(x, y, size * 0.34)
  for (const { angle, reach } of spikes) {
    const dx = Math.cos(angle) * size
    const dy = Math.sin(angle) * size
    graphics.fillTriangle(
      x + dx * reach,
      y + dy * reach,
      x - dy * 0.17,
      y + dx * 0.17,
      x + dy * 0.17,
      y - dx * 0.17
    )
  }
}

type Line = Point & {
  dx: number
  dy: number
  angle: number
  length: number
  flight: number
}

function getLine(start: Point, end: Point): Line {
  const length = Math.max(1, Math.hypot(end.x - start.x, end.y - start.y))
  const dx = (end.x - start.x) / length
  const dy = (end.y - start.y) / length
  const flight = Phaser.Math.Clamp(
    length * FLIGHT_PER_PIXEL,
    MIN_FLIGHT_DURATION,
    FLIGHT_DURATION
  )
  return { ...start, dx, dy, angle: Math.atan2(dy, dx), length, flight }
}

/** Water comet: round white-hot head and a ragged body tapering backward. */
function drawBolt(
  graphics: Phaser.GameObjects.Graphics,
  line: Line,
  sinceFire: number,
  scale: number
) {
  const speed = line.length / line.flight
  // Long enough to overlap itself between two frames of a long shot.
  const length = Math.max(BOLT_LENGTH * scale, speed * 26)
  const head = speed * sinceFire + 16 * scale
  const tail = Math.max(0, head - length)
  if (tail >= line.length) return
  const span = head - tail
  const cap = Math.min(0.5, (BOLT_HALF * scale) / span)
  for (const [color, width, from, alpha] of [
    [EDGE, 1.35, 0, 0.35],
    [EDGE, 1, 0, 1],
    [BODY, 0.8, 0.06, 1],
    [LIGHT, 0.58, 0.18, 1],
    [WHITE, 0.4, 0.34, 1]
  ]) {
    const left: Phaser.Math.Vector2[] = []
    const right: Phaser.Math.Vector2[] = []
    for (let step = 0; step <= 24; step++) {
      const u = from + ((1 - from) * step) / 24
      const local = step / 24
      const round = clamp01((local - 1 + cap) / cap)
      const profile = Math.pow(local, 0.6) * Math.sqrt(1 - round * round)
      const x = Math.min(line.length, tail + span * u)
      const side = (phase: number) =>
        BOLT_HALF *
        scale *
        width *
        profile *
        (1 + Math.sin(x * 0.13 + phase) * 0.28 * (1 - local))
      const a = side(0)
      const b = side(2.4)
      const px = line.x + line.dx * x
      const py = line.y + line.dy * x
      left.push(new Phaser.Math.Vector2(px - line.dy * a, py + line.dx * a))
      right.push(new Phaser.Math.Vector2(px + line.dy * b, py - line.dx * b))
    }
    graphics.fillStyle(color, alpha)
    graphics.fillPoints([...left, ...right.reverse()], true)
  }
}

export const snipeShotAnimation: AbilityAnimation = (args) => {
  const { scene, pokemonsOnBoard, positionX, positionY, flip, delay } = args
  const { targetX, targetY, data } = args
  if (
    !isBoardCell(targetX, targetY) ||
    (targetX === positionX && targetY === positionY)
  )
    return

  const getAnchors = (x: number, y: number) => {
    const [cellX, cellY] = transformEntityCoordinates(x, y, flip)
    const pokemon = findPokemonAt(pokemonsOnBoard, x, y)
    return getPokemonAnchors(pokemon, { x: cellX, y: cellY })
  }
  /** Lower body, where the water hits. */
  const getContact = (cell: Point) => {
    const { x, y, center } = getAnchors(cell.x, cell.y)
    return { x, y: Phaser.Math.Linear(y, center, 0.7) }
  }

  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const stars = caster?.pokemon?.stars ?? STAR_SCALES.length
  const scale = STAR_SCALES[Phaser.Math.Clamp(stars, 1, STAR_SCALES.length) - 1]
  const shooter = getShooter(caster)
  const [pose] = shooter
    ? getSpriteFrameTimes(
        caster,
        Ability.SNIPE_SHOT,
        shooter.duration * DURATION_UNIT_MS,
        [shooter.fire * DURATION_UNIT_MS]
      )
    : [DEFAULT_FIRE]
  // The cast clock starts a frame after the sprite's.
  const fire = pose - TWEEN_LAG

  const getShot = () => {
    const end = getContact({ x: targetX, y: targetY })
    const { x, center } = getAnchors(positionX, positionY)
    const body = getLine({ x, y: center }, end)
    const reach = Math.min(26, body.length / 3)
    return getLine(
      getShooterTip(caster, body.angle) ?? {
        x: x + body.dx * reach,
        y: center + body.dy * reach * 0.7
      },
      end
    )
  }
  // The muzzle is read again on the firing frame, once the pose is on screen.
  let shot = getShot()
  let fired = false

  const count = (base: number) => Math.round(base * scale)
  const muzzle = makeSplash(
    shot.angle,
    MUZZLE_REACH * scale,
    1.8,
    count(9),
    count(7)
  )
  // Victims from the payload; a cast without one (a bounced shot) hits the aim.
  const cells = Array.isArray(data?.targets)
    ? getImpactCells(data)
    : [{ x: targetX, y: targetY }]
  // Smaller splashes on a crowded line, or they hide every unit on it.
  const hitScale = scale * Phaser.Math.Clamp(1.24 - cells.length * 0.08, 0.7, 1)
  const hits = cells.map((cell) => {
    const pokemon = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    return {
      cell,
      pokemon,
      point: getContact(cell),
      arrival: Infinity,
      spikes: makeSpikes(shot.angle),
      tint: addPokemonTintOverlay(scene, pokemon, BODY),
      splash: makeSplash(
        shot.angle,
        SPLASH_REACH * hitScale,
        Math.PI,
        count(16),
        count(12)
      )
    }
  })
  const wakeCount = Math.max(3, Math.round(shot.length / WAKE_STEP))
  const wake = Array.from({ length: wakeCount }, (_, index) => ({
    at: (index + 0.5) / wakeCount,
    half: random(5.5, 11) * scale,
    side: (index % 2 ? 1 : -1) * random(4, 22) * scale,
    lifetime: WAKE_LIFETIME * random(0.7, 1)
  }))

  const [back, front] = addProceduralEffect(scene, {
    depths: [DEPTH.PROJECTILE, DEPTH.HIT_FX_ABOVE_POKEMON],
    duration: fire + FLIGHT_DURATION + SPLASH_DURATION,
    delay,
    companions: hits.map(({ tint }) => tint),
    onUpdate: (elapsed) => {
      const sinceFire = elapsed - fire
      if (sinceFire < 0) {
        const sprite = caster?.sprite
        if (!sprite?.active) return
        const { frame } = sprite
        const eye = sprite
          .getWorldTransformMatrix()
          .transformPoint(
            frame.x + frame.width * 0.62 - sprite.displayOriginX,
            frame.y + frame.height * 0.36 - sprite.displayOriginY
          )
        const swell = Math.sin(Math.PI * clamp01(elapsed / fire))
        drawGlint(front, eye, 31 * (0.4 + 0.6 * scale) * swell)
        return
      }
      if (!fired) {
        fired = true
        shot = getShot()
        for (const hit of hits) {
          hit.point = getContact(hit.cell)
          const along =
            (hit.point.x - shot.x) * shot.dx + (hit.point.y - shot.y) * shot.dy
          hit.arrival = shot.flight * clamp01(along / shot.length)
        }
      }

      drawTears(
        back,
        wake.flatMap(({ at, half, side, lifetime }) => {
          const life = (sinceFire - at * shot.flight) / lifetime
          if (life <= 0 || life >= 1) return []
          // One torn stream at first, then drops drifting apart and falling.
          const x = shot.length * at
          const drift = side * (0.3 + life * 0.7)
          return [
            {
              x: shot.x + shot.dx * x - shot.dy * drift,
              y: shot.y + shot.dy * x + shot.dx * drift + 16 * life * life,
              angle: shot.angle,
              // Never behind the muzzle.
              length: Math.min(x, WAKE_STEP * 2.8 * (1 - life * 0.75)),
              half: half * (1 - life * life)
            }
          ]
        })
      )
      drawBolt(back, shot, sinceFire, scale)
      drawSplash(front, shot, muzzle, sinceFire)

      for (const hit of hits) {
        const age = sinceFire - hit.arrival
        const tint =
          clamp01(age / TINT.peak) *
          (1 - clamp01((age - TINT.hold) / (TINT.end - TINT.hold)))
        syncPokemonTintOverlay(hit.tint, hit.pokemon?.sprite, tint * TINT.alpha)
        drawSplash(front, hit.point, hit.splash, age)
        drawFlash(front, hit.point, hit.spikes, FLASH.radius * hitScale, age)
      }
    }
  })
}
