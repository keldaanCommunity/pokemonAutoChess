import Phaser from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  drawFourPointStar,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getBoardBeamLine,
  getImpactCells,
  getPokemonAnchors,
  getSpriteFrameTimes,
  interpolateColor,
  syncPokemonTintOverlay
} from "./helpers"

const TAU = Math.PI * 2
const random = Phaser.Math.FloatBetween

// Magearna's Shoot animation: the arm is extended from frame 3 on.
const SPRITE_DURATION = 30 * DURATION_UNIT_MS
const SPRITE_ARM_OUT = 12 * DURATION_UNIT_MS

const BEAM_TRAVEL = 140
const BEAM_HOLD = 300
const BEAM_FADE = 160
const ORB_GROW = 200
const IMPACT_SPAN = 600
const SWIRL_RADIUS = 40
const BODY_HEIGHT = 58
const MUZZLE_REACH_X = 18
const MUZZLE_REACH_Y = 10

const palette = {
  violet: 0x7a3cff,
  lilac: 0xb07cff,
  magenta: 0xe040c0,
  pink: 0xff8ae6,
  blush: 0xffc2f0,
  white: 0xffffff
}

type Point = { x: number; y: number }
type Streak = {
  angle: number
  start: number
  length: number
  color: number
}
type Crescent = { angle: number; spin: number; start: number }
type Puff = {
  angle: number
  distance: number
  radius: number
  mix: number
  phase: number
}
type Bubble = {
  angle: number
  distance: number
  radius: number
  start: number
  ring: boolean
}
type Ray = { angle: number; length: number }

function makePuffs(count: number, forward: number, reach: number): Puff[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * TAU + random(-0.3, 0.3)
    // Throw the cloud forward along the beam: +40% ahead, -40% behind.
    const bias = 1 + 0.4 * Math.cos(angle - forward)
    return {
      angle,
      distance: reach * bias * random(0.55, 1),
      radius: random(8, 12),
      mix: random(0, 1),
      phase: random(0, TAU)
    }
  })
}

function drawCrescent(
  graphics: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  rotation: number,
  color: number,
  alpha: number
) {
  const points: Phaser.Math.Vector2[] = []
  for (let step = 0; step <= 10; step++) {
    const theta = rotation - 1.3 + (2.6 * step) / 10
    points.push(
      new Phaser.Math.Vector2(
        x + Math.cos(theta) * radius,
        y + Math.sin(theta) * radius
      )
    )
  }
  const inner = radius * 0.78
  const offsetX = x + Math.cos(rotation) * radius * 0.35
  const offsetY = y + Math.sin(rotation) * radius * 0.35
  for (let step = 10; step >= 0; step--) {
    const theta = rotation - 1.15 + (2.3 * step) / 10
    points.push(
      new Phaser.Math.Vector2(
        offsetX + Math.cos(theta) * inner,
        offsetY + Math.sin(theta) * inner
      )
    )
  }
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(points, true)
}

function drawPetalCloud(
  graphics: Phaser.GameObjects.Graphics,
  center: Point,
  puffs: Puff[],
  age: number,
  grow: number,
  hold: number,
  fade: number
) {
  if (age < 0) return
  const swell = Phaser.Math.Easing.Cubic.Out(clamp01(age / grow))
  const vanish = clamp01((age - hold) / fade)
  const alpha = 1 - vanish * vanish
  if (alpha <= 0) return
  for (const puff of puffs) {
    const reach = puff.distance * swell * (1 + vanish * 0.25)
    const radius = puff.radius * (0.35 + swell * 0.65) * (1 - vanish * 0.4)
    const x = center.x + Math.cos(puff.angle) * reach
    const y = center.y + Math.sin(puff.angle) * reach * 0.8
    drawSmokeCloud(
      graphics,
      x,
      y,
      radius,
      radius * 0.9,
      interpolateColor(palette.pink, palette.magenta, puff.mix),
      alpha,
      puff.phase + age * 0.01
    )
    graphics.fillStyle(palette.blush, alpha * 0.9)
    graphics.fillRect(x - radius * 0.45, y - radius * 0.5, radius * 0.5, 2)
  }
}

function drawBeam(
  graphics: Phaser.GameObjects.Graphics,
  length: number,
  sinceFire: number
) {
  graphics.clear()
  if (sinceFire < 0 || length <= 0) return
  const head = length * clamp01(sinceFire / BEAM_TRAVEL)
  const fade = clamp01((sinceFire - BEAM_TRAVEL - BEAM_HOLD) / BEAM_FADE)
  if (fade >= 1) return
  // The beam thins out as it fades instead of turning translucent.
  const thickness = 1 - fade * 0.85
  const alpha = 1 - fade * fade
  const taper = Math.min(24, head)
  const layers = [
    { color: palette.magenta, half: 19, alpha: 0.3 },
    { color: palette.magenta, half: 14, alpha: 0.95 },
    { color: palette.pink, half: 9.5, alpha: 1 },
    { color: palette.white, half: 4.5, alpha: 1 }
  ]
  for (const layer of layers) {
    const top: Phaser.Math.Vector2[] = []
    const bottom: Phaser.Math.Vector2[] = []
    for (let step = 0; step <= 24; step++) {
      const x = (head * step) / 24
      const tip = clamp01((head - x) / Math.max(1, taper))
      const ripple = 1 + Math.sin(x * 0.09 - sinceFire * 0.05) * 0.1
      const half =
        layer.half * thickness * ripple * Math.sqrt(tip) * (x < 6 ? 0.7 : 1)
      top.push(new Phaser.Math.Vector2(x, -half))
      bottom.push(new Phaser.Math.Vector2(x, half))
    }
    graphics.fillStyle(layer.color, layer.alpha * alpha)
    graphics.fillPoints([...top, ...bottom.reverse()], true)
  }

  // Light streaks racing along the beam.
  for (let index = 0; index < 6; index++) {
    const travel = (sinceFire * 0.9 + index * 57) % Math.max(1, length)
    if (travel > head - 10) continue
    const lane = ((index % 3) - 1) * 5 * thickness
    graphics.fillStyle(index % 2 ? palette.white : palette.blush, alpha * 0.9)
    graphics.fillRect(travel, lane - 1, Math.min(26, head - travel), 2)
  }

  if (sinceFire < BEAM_TRAVEL) {
    graphics.fillStyle(palette.white, 1)
    graphics.fillCircle(head - 4, 0, 9)
  }
}

export const fleurCannonAnimation: AbilityAnimation = (args) => {
  const { scene, pokemonsOnBoard, positionX, positionY, flip, delay } = args
  const line = getBoardBeamLine(args)
  if (!line) return

  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const casterFallback = { x: casterCellX, y: casterCellY }
  // Beam fires on the sprite's arm extension, sped up like the sprite.
  const [fire] = getSpriteFrameTimes(
    caster,
    Ability.FLEUR_CANNON,
    SPRITE_DURATION,
    [SPRITE_ARM_OUT]
  )

  const getMuzzle = () => {
    const anchors = getPokemonAnchors(caster, casterFallback, BODY_HEIGHT)
    const scale = Math.max(24, anchors.y - anchors.top) / BODY_HEIGHT
    return {
      ground: { x: anchors.x, y: anchors.y },
      body: anchors.center,
      x: anchors.x + line.dx * MUZZLE_REACH_X * scale,
      y: anchors.center + line.dy * MUZZLE_REACH_Y * scale
    }
  }
  const start = getMuzzle()
  const bodyOffset = start.body - start.ground.y
  const getLength = (muzzle: Point) => {
    const { left, right, top, bottom } = line.bounds
    let length = Infinity
    if (line.dx > 0) length = Math.min(length, (right - muzzle.x) / line.dx)
    if (line.dx < 0) length = Math.min(length, (left - muzzle.x) / line.dx)
    if (line.dy > 0) length = Math.min(length, (bottom - muzzle.y) / line.dy)
    if (line.dy < 0) length = Math.min(length, (top - muzzle.y) / line.dy)
    return Math.max(0, length)
  }
  const beamLength = getLength(start)

  const streaks: Streak[] = Array.from({ length: 6 }, (_, index) => ({
    angle: (index / 6) * TAU + random(-0.35, 0.35),
    start: (index / 6) * Math.max(40, fire - 120) + random(0, 30),
    length: random(26, 40),
    color: index % 2 ? palette.magenta : palette.pink
  }))
  const sparkles = streaks.map(() => ({
    x: random(-34, 34),
    y: random(-62, -18),
    size: random(5, 7)
  }))
  const crescents: Crescent[] = Array.from({ length: 5 }, (_, index) => ({
    angle: (index / 5) * TAU + random(-0.3, 0.3),
    spin: random(1.2, 1.8),
    start: random(0, 50)
  }))
  const muzzlePuffs = makePuffs(7, line.angle, 16)

  const hits = getImpactCells(args.data).map((cell) => {
    const [x, y] = transformEntityCoordinates(cell.x, cell.y, flip)
    // The beam crosses each victim at the caster's body height.
    const along = Math.max(
      0,
      (x - start.x) * line.dx + (y + bodyOffset - start.y) * line.dy
    )
    const point = {
      x: start.x + line.dx * along,
      y: start.y + line.dy * along
    }
    const pokemon = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    return {
      point,
      arrival: fire + BEAM_TRAVEL * clamp01(along / Math.max(1, beamLength)),
      pokemon,
      tint: addPokemonTintOverlay(scene, pokemon, palette.pink),
      puffs: makePuffs(7, line.angle, 18),
      rays: Array.from(
        { length: 8 },
        (_, index): Ray => ({
          angle: line.angle + (index / 8) * TAU + random(-0.2, 0.2),
          length: random(20, 28)
        })
      ),
      bubbles: Array.from(
        { length: 11 },
        (_, index): Bubble => ({
          angle: random(0, TAU),
          distance: random(22, 38),
          radius: index < 7 ? random(4, 6) : random(6, 9),
          start: random(130, 190),
          ring: index >= 7
        })
      )
    }
  })

  const beam = scene.add.graphics().setDepth(DEPTH.HIT_FX_BELOW_POKEMON)
  const lastArrival = Math.max(
    fire + BEAM_TRAVEL,
    ...hits.map((h) => h.arrival)
  )
  const duration = Math.max(
    fire + BEAM_TRAVEL + BEAM_HOLD + BEAM_FADE,
    lastArrival + IMPACT_SPAN
  )

  const [ground, behind, front, impactLayer] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ] as const,
    duration,
    delay,
    companions: [beam, ...hits.map((hit) => hit.tint)],
    onUpdate: (elapsed) => {
      const muzzle = getMuzzle()
      const sinceFire = elapsed - fire
      const beamEnd = fire + BEAM_TRAVEL + BEAM_HOLD + BEAM_FADE

      // Pink swirl on the ground under Magearna.
      const swirlAlpha =
        clamp01(elapsed / 120) * (1 - clamp01((elapsed - beamEnd + 220) / 220))
      if (swirlAlpha > 0) {
        const rx = SWIRL_RADIUS * (0.75 + 0.25 * clamp01(elapsed / 200))
        const ry = rx * GROUND_EFFECT_HEIGHT_RATIO
        ground.fillStyle(palette.magenta, swirlAlpha * 0.16)
        ground.fillEllipse(muzzle.ground.x, muzzle.ground.y, rx * 2, ry * 2)
        for (let arm = 0; arm < 3; arm++) {
          const base = elapsed * 0.008 + (arm * TAU) / 3
          for (let step = 0; step < 14; step++) {
            const t = step / 13
            const theta = base + t * 2.4
            const r = 0.45 + t * 0.55
            ground.fillStyle(
              t > 0.6 ? palette.white : palette.pink,
              swirlAlpha * (0.35 + t * 0.65)
            )
            ground.fillRect(
              muzzle.ground.x + Math.cos(theta) * rx * r - 2,
              muzzle.ground.y + Math.sin(theta) * ry * r - 1,
              4,
              2
            )
          }
        }
      }

      // Light streaks rising around the caster during the charge.
      streaks.forEach((streak, index) => {
        const age = elapsed - streak.start
        const life = clamp01(age / 240)
        if (age < 0 || life >= 1) return
        const layer = Math.sin(streak.angle) < 0 ? behind : front
        const x = muzzle.ground.x + Math.cos(streak.angle) * 30
        const base =
          muzzle.ground.y + Math.sin(streak.angle) * 15 - life * life * 70
        const alpha = 1 - clamp01((life - 0.65) / 0.35)
        // Tapered light streak: glow around a thin white core.
        const top = base - streak.length
        const widest = base - streak.length * 0.35
        for (const [color, half, opacity] of [
          [streak.color, 4, 0.85],
          [palette.white, 1.5, 1]
        ]) {
          layer.fillStyle(color, alpha * opacity)
          layer.fillTriangle(x, top, x - half, widest, x + half, widest)
          layer.fillTriangle(x - half, widest, x + half, widest, x, base)
        }
        const sparkle = sparkles[index]
        const twinkle = Math.sin(clamp01(age / 200) * Math.PI)
        drawFourPointStar(
          front,
          muzzle.ground.x + sparkle.x,
          muzzle.ground.y + sparkle.y,
          sparkle.size * (0.6 + twinkle * 0.4),
          palette.white,
          twinkle
        )
      })

      // Crescents converging on the arm.
      crescents.forEach((crescent) => {
        const span = Math.max(60, fire - crescent.start)
        const t = clamp01((elapsed - crescent.start) / span)
        if (elapsed < crescent.start || t >= 1) return
        const eased = Phaser.Math.Easing.Quadratic.In(t)
        const angle = crescent.angle + eased * crescent.spin
        const radius = 34 * (1 - eased) + 4
        const alpha = clamp01(t / 0.2) * (1 - clamp01((t - 0.85) / 0.15))
        drawCrescent(
          front,
          muzzle.x + Math.cos(angle) * radius,
          muzzle.y + Math.sin(angle) * radius,
          6,
          angle + Math.PI,
          palette.blush,
          alpha
        )
      })

      // Orb charging on the arm, held while the beam fires.
      const grow = clamp01((elapsed - (fire - ORB_GROW)) / ORB_GROW)
      const orbFade = clamp01((sinceFire - BEAM_TRAVEL - BEAM_HOLD) / BEAM_FADE)
      if (grow > 0 && orbFade < 1) {
        const pulse = sinceFire > 0 ? Math.sin(sinceFire / 30) * 1.5 : 0
        const radius = (3 + grow * 9 + pulse) * (1 - orbFade * 0.6)
        const alpha = 1 - orbFade * orbFade
        front.fillStyle(palette.magenta, alpha * 0.3)
        front.fillCircle(muzzle.x, muzzle.y, radius + 7)
        front.fillStyle(palette.pink, alpha)
        front.fillCircle(muzzle.x, muzzle.y, radius)
        front.fillStyle(palette.white, alpha)
        front.fillCircle(muzzle.x, muzzle.y, radius * 0.6)
      }

      // Beam from the arm to the board edge.
      beam.setPosition(muzzle.x, muzzle.y).setRotation(line.angle)
      drawBeam(beam, getLength(muzzle), sinceFire)

      // Petal cloud blooming at the muzzle.
      drawPetalCloud(front, muzzle, muzzlePuffs, sinceFire, 90, 150, 160)

      for (const hit of hits) {
        const age = elapsed - hit.arrival
        const { x, y } = hit.point
        const tint =
          age < 0 ? 0 : clamp01(age / 60) * (1 - clamp01((age - 90) / 190))
        syncPokemonTintOverlay(hit.tint, hit.pokemon?.sprite, tint * 0.6)
        if (age < 0) continue

        // Dissipation: violet bubbles and pink rings drifting out.
        for (const bubble of hit.bubbles) {
          const life = clamp01((age - bubble.start) / 330)
          if (age < bubble.start || life >= 1) continue
          const eased = Phaser.Math.Easing.Quadratic.Out(life)
          const bx = x + Math.cos(bubble.angle) * bubble.distance * eased
          const by =
            y +
            Math.sin(bubble.angle) * bubble.distance * eased * 0.8 -
            eased * 8
          const alpha = 1 - life * life
          if (bubble.ring) {
            impactLayer.lineStyle(2.5, palette.blush, alpha)
            impactLayer.strokeCircle(bx, by, bubble.radius * (0.7 + life * 0.5))
          } else {
            const radius = bubble.radius * (1 - life * 0.3)
            impactLayer.fillStyle(
              interpolateColor(palette.violet, palette.lilac, life),
              alpha
            )
            impactLayer.fillCircle(bx, by, radius)
            impactLayer.fillStyle(palette.blush, alpha * 0.9)
            impactLayer.fillRect(bx - radius * 0.5, by - radius * 0.5, 2, 2)
          }
        }

        drawPetalCloud(impactLayer, hit.point, hit.puffs, age, 90, 200, 180)

        // White starburst, held briefly at full strength.
        const flash = clamp01(age / 30) * (1 - clamp01((age - 100) / 60))
        if (flash > 0) {
          for (const ray of hit.rays) {
            const forward = 1 + 0.4 * Math.cos(ray.angle - line.angle)
            const reach = ray.length * forward * (0.6 + clamp01(age / 60) * 0.4)
            const side = ray.angle + Math.PI / 2
            impactLayer.fillStyle(palette.white, flash)
            impactLayer.fillTriangle(
              x + Math.cos(side) * 3,
              y + Math.sin(side) * 3,
              x - Math.cos(side) * 3,
              y - Math.sin(side) * 3,
              x + Math.cos(ray.angle) * reach,
              y + Math.sin(ray.angle) * reach * 0.8
            )
          }
          impactLayer.fillStyle(palette.blush, flash)
          impactLayer.fillCircle(x, y, 13)
          impactLayer.fillStyle(palette.white, flash)
          impactLayer.fillCircle(x, y, 9)
        }
      }
    }
  })
}
