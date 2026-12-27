import Phaser from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Pkm, PkmIndex } from "../../../../../types/enum/Pokemon"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type PokemonSprite from "../pokemon-sprite"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getPokemonAnchors,
  getQuadraticBezierPoint,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage and burn are applied at the cast.
const SPURT_DURATION = 140
const JET_START = 80
const CONTACT = 300
const JET_HOLD = 400
const JET_RETRACT = 130
// The flash holds at full strength, then fades; a ring spreads on the ground.
const FLASH_HOLD = 60
const FLASH_DURATION = 220
const RING_DURATION = 200
// Steam is the PUFF_WHITE sprite: each puff plays frames 0-3 (frame 4
// already shows the crosshatched dissolve) from the cast clock, holds and
// fades, without any wobble.
const PUFF_KEY = "PUFF_WHITE"
const PUFF_FRAME_MS = 50
const PUFF_LAST_FRAME = 3
const PUFF_GROW = (PUFF_LAST_FRAME + 1) * PUFF_FRAME_MS
// Target cloud: puffs keep spawning so it churns, staying on the target and
// spreading as they age; the target stays hidden while the cloud lasts.
const CLOUD_PUFFS = 9
const CLOUD_STAGGER = 26
const CLOUD_HOLD = 80
const CLOUD_FADE = 170
const CLOUD_LIFETIME = PUFF_GROW + CLOUD_HOLD + CLOUD_FADE
// Ground steam: one puff per cell of the 3x3 hit area, sliding out from the
// target to its cell so the square reads.
const GROUND_GROW = PUFF_GROW
const GROUND_START = 30
const GROUND_STAGGER = 70
const GROUND_HOLD = 160
const GROUND_FADE = 220
const BURN_STAGGER = 60
const BURN_RISE = 40
const BURN_FADE = 450
// Embers rise out of the top of the cloud as it lifts.
const EMBER_COUNT = 8
const EMBER_START = 150
const EMBER_STAGGER = 25
const EMBER_LIFETIME = 450
const DURATION =
  CONTACT +
  Math.max(
    (CLOUD_PUFFS - 1) * CLOUD_STAGGER + CLOUD_LIFETIME,
    EMBER_START + (EMBER_COUNT - 1) * EMBER_STAGGER + 20 + EMBER_LIFETIME,
    GROUND_START +
      GROUND_STAGGER +
      30 +
      GROUND_GROW +
      GROUND_HOLD +
      GROUND_FADE,
    BURN_STAGGER + BURN_RISE + BURN_FADE
  )

const WHITE = 0xffffff
const CREAM = 0xfff1cc
// Light peach: multiplied over the grey puff it gives a warm, airy steam.
const STEAM_TINT = 0xffead4
// Whiter and warmer for the hot core of the eruption on the target.
const CLOUD_TINT = 0xfff6ea
const GOLD = 0xffc860
const ORANGE = 0xff8a3a
const BURN = 0xff4a10
const BURN_PEAK = 0.7

const JET_SEGMENTS = 20
const ARM_SPREAD = 16
// The jet base widens over this many px out of the barrel.
const MUZZLE_TAPER = 18
const CLOUD_RX = 34
const CLOUD_RY = 18
const CLOUD_ALPHA = 0.9
const CLOUD_SCALE = 1.9
// A gold copy just behind each cloud puff ties it to the jets.
const RIM_SCALE = 1.12
const RIM_ALPHA = 0.8
const RING_RADIUS = 72
const GROUND_ALPHA = 0.85
// The puff frame is 32 px: about 90 px wide fills a 96 px cell edge to edge
// once neighbors overlap; flattened to lie on the ground.
const GROUND_SCALE_X = 3
const GROUND_SCALE_Y = 2.2

/**
 * Volcanion's arm cannons in each sprite direction (the `Anim/<d>/` of the
 * frame name), in source pixels. `tips`: the two white muzzle balls of its
 * Shoot frame 1 (facing away, 3-5, only their top arc shows, so those are
 * lowered to the barrel center). `shifts`: where the body sits relative to
 * that frame in Shoot frames 0-5 (the recoil pushes it back along the aim),
 * then in any other animation (Idle, with its smaller source box).
 */
type ArmCannons = {
  tips: readonly (readonly [number, number])[]
  shifts: readonly (readonly [number, number])[]
}
const ARM_CANNONS: Record<string, readonly ArmCannons[]> = {
  [PkmIndex[Pkm.VOLCANION]]: [
    {
      tips: [
        [21, 36],
        [42, 36]
      ],
      shifts: [
        [0, -1],
        [0, 0],
        [0, -6],
        [0, -8],
        [0, -9],
        [0, -5],
        [-4, -7]
      ]
    },
    {
      tips: [
        [50, 18],
        [34, 20]
      ],
      shifts: [
        [-1, -1],
        [0, 0],
        [-6, -6],
        [-7, -7],
        [-8, -8],
        [-7, -6],
        [-4, -4]
      ]
    },
    {
      tips: [
        [55, 16],
        [49, 20]
      ],
      shifts: [
        [-1, 0],
        [0, 0],
        [-6, 0],
        [-8, 0],
        [-8, 0],
        [-6, 0],
        [-6, -5]
      ]
    },
    {
      tips: [
        [35, 13],
        [46, 15]
      ],
      shifts: [
        [-1, 1],
        [0, 0],
        [-6, 6],
        [-7, 7],
        [-8, 8],
        [-6, 6],
        [-5, -5]
      ]
    },
    {
      tips: [
        [24, 7],
        [39, 7]
      ],
      shifts: [
        [0, 1],
        [0, 0],
        [0, 8],
        [0, 9],
        [0, 10],
        [0, 8],
        [-4, -2]
      ]
    },
    {
      tips: [
        [28, 13],
        [17, 15]
      ],
      shifts: [
        [1, 1],
        [0, 0],
        [6, 6],
        [7, 7],
        [8, 8],
        [6, 6],
        [-3, -5]
      ]
    },
    {
      tips: [
        [8, 16],
        [14, 20]
      ],
      shifts: [
        [1, 0],
        [0, 0],
        [6, 0],
        [8, 0],
        [8, 0],
        [6, 0],
        [-2, -5]
      ]
    },
    {
      tips: [
        [13, 18],
        [29, 20]
      ],
      shifts: [
        [1, -1],
        [0, 0],
        [6, -6],
        [7, -7],
        [8, -8],
        [7, -6],
        [-4, -4]
      ]
    }
  ]
}
const IDLE_SHIFT = 6

/** World positions of the caster's two arm cannon tips, for a known sprite. */
function getArmTips(pokemon: PokemonSprite | undefined) {
  const sprite = pokemon?.sprite
  if (!sprite?.active) return undefined
  const match = /\/(\w+)\/Anim\/(\d)\/(\d+)/.exec(String(sprite.frame.name))
  const cannons = match && ARM_CANNONS[sprite.texture.key]?.[Number(match[2])]
  if (!cannons) return undefined
  const frame = Number(match[3])
  const [shiftX, shiftY] =
    cannons.shifts[
      match[1] === "Shoot" && frame < IDLE_SHIFT ? frame : IDLE_SHIFT
    ]
  const matrix = sprite.getWorldTransformMatrix()
  return cannons.tips.map(([x, y]) =>
    matrix.transformPoint(
      x + shiftX + 0.5 - sprite.displayOriginX,
      y + shiftY + 0.5 - sprite.displayOriginY
    )
  )
}

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }
type Puff = {
  start: number
  offsetX: number
  offsetY: number
  scale: number
  flipX: boolean
}

export const steamEruptionAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  ap,
  data
}) => {
  if (!isBoardCell(targetX, targetY)) return
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const targetCell = transformEntityCoordinates(targetX, targetY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const targetSprite = findPokemonAt(pokemonsOnBoard, targetX, targetY)
  const steamScale = Phaser.Math.Clamp(1 + (ap ?? 0) / 200, 1, 1.3)

  // One jet runs almost straight, the other bows out so they converge.
  const bowSide = Math.random() < 0.5 ? -1 : 1
  const jets = [-1, 1].map((side) => ({
    side,
    bow: side === bowSide ? random(30, 38) : random(4, 8),
    phase: random(0, Math.PI * 2),
    blobs: Array.from({ length: 3 }, (_, index) => ({
      offset: index / 3 + random(-0.05, 0.05),
      size: random(3, 4)
    }))
  }))
  const embers = Array.from({ length: EMBER_COUNT }, (_, index) => ({
    start: CONTACT + EMBER_START + index * EMBER_STAGGER + random(0, 20),
    offsetX: random(-26, 26),
    offsetY: random(-34, -24),
    rise: random(62, 80),
    phase: random(0, Math.PI * 2),
    size: index % 3 === 2 ? 4 : 6
  }))

  // Victims from the payload; a cast without one (the viewer, replays)
  // tints the aimed target only.
  const victimCells = Array.isArray(data?.targets)
    ? getImpactCells(data)
    : [{ x: targetX, y: targetY }]
  const victims = victimCells.flatMap((cell) => {
    const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const overlay = addPokemonTintOverlay(scene, sprite, BURN)
    if (!sprite || !overlay) return []
    const ring = Math.max(
      Math.abs(cell.x - targetX),
      Math.abs(cell.y - targetY)
    )
    return [{ sprite, overlay, start: CONTACT + ring * BURN_STAGGER }]
  })
  victims.forEach(({ overlay }) => overlay.setAlpha(0))

  // Precomputed puffs: a churning cloud on the target, low steam on every
  // in-bounds cell of the 3x3 hit area.
  const angleOffset = random(0, Math.PI * 2)
  const cloudPuffs: Puff[] = Array.from({ length: CLOUD_PUFFS }, (_, index) => {
    const angle = angleOffset + index * 2.4 + random(-0.3, 0.3)
    const reach = index < 2 ? random(0, 0.3) : random(0.45, 1)
    return {
      start: CONTACT + index * CLOUD_STAGGER,
      offsetX: Math.cos(angle) * CLOUD_RX * reach,
      offsetY: Math.sin(angle) * CLOUD_RY * reach,
      scale: CLOUD_SCALE * (index < 2 ? 1.15 : random(0.85, 1.05)),
      flipX: Math.random() < 0.5
    }
  })
  const groundPuffs: Puff[] = [-1, 0, 1].flatMap((dy) =>
    [-1, 0, 1].flatMap((dx) => {
      if (!isBoardCell(targetX + dx, targetY + dy)) return []
      const [cellX, cellY] = transformEntityCoordinates(
        targetX + dx,
        targetY + dy,
        flip
      )
      const ring = Math.max(Math.abs(dx), Math.abs(dy))
      return [
        {
          start: CONTACT + GROUND_START + ring * GROUND_STAGGER + random(0, 30),
          offsetX: cellX - targetCell[0] + random(-4, 4),
          offsetY: cellY - targetCell[1] + random(-4, 4),
          scale: random(0.92, 1.05),
          flipX: Math.random() < 0.5
        }
      ]
    })
  )
  const hasPuff = scene.textures.get("abilities").has(`${PUFF_KEY}/000.png`)
  const makePuff = (puff: Puff, depth: number) =>
    scene.add
      .image(0, 0, "abilities", `${PUFF_KEY}/000.png`)
      .setOrigin(0.5)
      .setDepth(depth)
      .setFlipX(puff.flipX)
      .setVisible(false)
  const groundSprites = hasPuff
    ? groundPuffs.map((puff) =>
        makePuff(puff, DEPTH.HIT_FX_BELOW_POKEMON).setTint(STEAM_TINT)
      )
    : []
  // Every rim is created before every body, so no rim covers a puff; all of
  // them before the graphics, so jets, flash and embers draw on top.
  const rimSprites = hasPuff
    ? cloudPuffs.map((puff) =>
        makePuff(puff, DEPTH.HIT_FX_ABOVE_POKEMON)
          .setTintMode(Phaser.TintModes.FILL)
          .setTint(GOLD)
      )
    : []
  const cloudSprites = hasPuff
    ? cloudPuffs.map((puff) =>
        makePuff(puff, DEPTH.HIT_FX_ABOVE_POKEMON).setTint(CLOUD_TINT)
      )
    : []

  const [front, ring] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.ABILITY_BELOW_POKEMON],
    duration: DURATION,
    delay,
    companions: [
      ...groundSprites,
      ...rimSprites,
      ...cloudSprites,
      ...victims.map(({ overlay }) => overlay)
    ],
    onUpdate: (elapsed) => {
      const caster = getPokemonAnchors(casterSprite, {
        x: casterCell[0],
        y: casterCell[1]
      })
      const target = getPokemonAnchors(targetSprite, {
        x: targetCell[0],
        y: targetCell[1]
      })
      const contact = { x: target.x, y: target.y - 6 }
      const dx = contact.x - caster.x
      const dy = contact.y - caster.center
      const length = Math.max(1, Math.hypot(dx, dy))
      const dir = { x: dx / length, y: dy / length }
      // Arm cannon tips from the sprite frame; for an unknown sprite, either
      // side of the upper body, across the aim.
      const armY = Phaser.Math.Linear(caster.top, caster.center, 0.55)
      const arms: Point[] =
        getArmTips(casterSprite) ??
        [-1, 1].map((side) => ({
          x: caster.x - dir.y * ARM_SPREAD * side,
          y: armY + dir.x * ARM_SPREAD * side * 0.5
        }))

      const cloud = { x: target.x, y: target.center }
      updateGroundSteam(elapsed, { x: target.x, y: target.y })
      updateCloud(elapsed, cloud)
      drawRing(elapsed, { x: target.x, y: target.y })
      jets.forEach((jet, index) => {
        drawJet(elapsed, jet, arms[index], contact)
      })
      arms.forEach((arm) => drawSpurt(elapsed, arm))
      drawFlash(elapsed, contact)
      drawEmbers(elapsed, cloud)
      updateBurn(elapsed)
    }
  })

  /** A short white-gold steam spurt at an arm cannon as the jet leaves. */
  const drawSpurt = (elapsed: number, at: Point) => {
    const p = elapsed / SPURT_DURATION
    if (p < 0 || p >= 1) return
    const alpha = 1 - p * p
    drawSmokeCloud(
      front,
      at.x,
      at.y - p * 6,
      6 + p * 6,
      5 + p * 4,
      CREAM,
      0.9 * alpha,
      p * 3
    )
    front.fillStyle(GOLD, alpha)
    front.fillCircle(at.x, at.y, 5 * (1 - p * 0.5))
    front.fillStyle(WHITE, alpha)
    front.fillCircle(at.x, at.y, 3 * (1 - p * 0.5))
  }

  /** A tapered steam jet along a bowed curve, widening as it travels. */
  const drawJet = (
    elapsed: number,
    jet: (typeof jets)[number],
    from: Point,
    to: Point
  ) => {
    const head = Phaser.Math.Easing.Sine.Out(
      clamp01((elapsed - JET_START) / (CONTACT - JET_START))
    )
    const retract = clamp01((elapsed - JET_HOLD) / JET_RETRACT)
    const tail = Phaser.Math.Easing.Quadratic.In(retract)
    if (head <= 0 || tail >= 1) return
    const thin = 1 - retract * 0.6

    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
    const len = Math.max(1, Math.hypot(to.x - from.x, to.y - from.y))
    const nx = -(to.y - from.y) / len
    const ny = (to.x - from.x) / len
    const control = {
      x: mid.x + nx * jet.bow * jet.side,
      y: mid.y + ny * jet.bow * jet.side
    }
    const at = (t: number) =>
      getQuadraticBezierPoint({ start: from, control, end: to }, t)

    const samples = Array.from({ length: JET_SEGMENTS + 1 }, (_, index) => {
      const t = Phaser.Math.Linear(tail, head, index / JET_SEGMENTS)
      const point = at(t)
      const ahead = at(Math.min(1, t + 0.02))
      const behind = at(Math.max(0, t - 0.02))
      const tx = ahead.x - behind.x
      const ty = ahead.y - behind.y
      const tl = Math.max(0.001, Math.hypot(tx, ty))
      // Steam widens with distance and boils along its length.
      const width =
        (Phaser.Math.Linear(3, 8, t) +
          Math.sin(t * len * 0.14 - elapsed * 0.05 + jet.phase) * 1.2) *
        thin
      // The base swells out of the barrel instead of starting at full width.
      const taper = Phaser.Math.Easing.Sine.Out(
        clamp01((t * len) / MUZZLE_TAPER)
      )
      return { ...point, px: -ty / tl, py: tx / tl, width, taper }
    })

    const layers: [number, number, number][] = [
      [GOLD, 3, 0.9],
      [CREAM, 1, 1],
      [WHITE, -0.55, 1]
    ]
    for (const [color, grow, alpha] of layers) {
      const halfWidth = (s: (typeof samples)[number]) =>
        (grow < 0 ? s.width * -grow : s.width + grow) * (0.3 + 0.7 * s.taper)
      const points = [
        ...samples.map(
          (s) =>
            new Phaser.Math.Vector2(
              s.x + s.px * halfWidth(s),
              s.y + s.py * halfWidth(s)
            )
        ),
        ...samples
          .slice()
          .reverse()
          .map(
            (s) =>
              new Phaser.Math.Vector2(
                s.x - s.px * halfWidth(s),
                s.y - s.py * halfWidth(s)
              )
          )
      ]
      front.fillStyle(color, alpha)
      front.fillPoints(points, true)
      const end = samples[samples.length - 1]
      front.fillCircle(end.x, end.y, halfWidth(end))
    }

    // A small glow stays on the barrel while the jet is attached to it.
    const glow = (1 - clamp01(tail * 8)) * thin
    if (glow > 0) {
      front.fillStyle(GOLD, glow)
      front.fillCircle(from.x, from.y, 4)
      front.fillStyle(WHITE, glow)
      front.fillCircle(from.x, from.y, 2.5)
    }

    // Bright blobs racing along the jet.
    front.fillStyle(WHITE, 1)
    for (const blob of jet.blobs) {
      const t = (blob.offset + elapsed * 0.004) % 1
      const along = Phaser.Math.Linear(tail, head, t)
      if (along >= head - 0.02) continue
      const point = at(along)
      front.fillCircle(point.x, point.y, blob.size * thin)
    }
  }

  /** White-hot flash with an orange center: holds, then fades. */
  const drawFlash = (elapsed: number, at: Point) => {
    const age = elapsed - CONTACT
    const p = age / FLASH_DURATION
    if (p < 0 || p >= 1) return
    const grow = Phaser.Math.Easing.Cubic.Out(p)
    const alpha =
      age < FLASH_HOLD
        ? 1
        : (1 - (age - FLASH_HOLD) / (FLASH_DURATION - FLASH_HOLD)) ** 2
    front.fillStyle(WHITE, 0.9 * alpha)
    front.fillEllipse(at.x, at.y, 44 + grow * 36, 32 + grow * 22)
    front.fillStyle(ORANGE, alpha)
    front.fillEllipse(at.x, at.y, 22 + grow * 12, 16 + grow * 8)
    front.fillStyle(WHITE, alpha)
    front.fillEllipse(at.x, at.y, 10, 8)
  }

  /** A white ring with a gold edge spreading on the ground at contact. */
  const drawRing = (elapsed: number, at: Point) => {
    const p = (elapsed - CONTACT) / RING_DURATION
    if (p < 0 || p >= 1) return
    const radius =
      RING_RADIUS * steamScale * (0.25 + 0.75 * Phaser.Math.Easing.Cubic.Out(p))
    const height = radius * GROUND_EFFECT_HEIGHT_RATIO
    const alpha = (1 - p) ** 2
    const width = Phaser.Math.Linear(5, 2, p)
    ring.lineStyle(width + 2, GOLD, alpha * 0.9)
    ring.strokeEllipse(at.x, at.y, radius * 2, height * 2)
    ring.lineStyle(width, WHITE, alpha)
    ring.strokeEllipse(at.x, at.y, radius * 2, height * 2)
  }

  /** Embers rise from the top of the cloud, swaying slowly, then fade. */
  const drawEmbers = (elapsed: number, cloud: Point) => {
    for (const ember of embers) {
      const age = elapsed - ember.start
      const q = age / EMBER_LIFETIME
      if (q < 0 || q >= 1) continue
      const x =
        cloud.x + ember.offsetX + Math.sin(age * 0.008 + ember.phase) * 3
      const y =
        cloud.y +
        ember.offsetY -
        ember.rise * Phaser.Math.Easing.Quadratic.Out(q)
      const alpha = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4
      const left = Math.round(x / 2) * 2 - ember.size / 2
      const top = Math.round(y / 2) * 2 - ember.size / 2
      front.fillStyle(ORANGE, alpha)
      front.fillRect(left, top, ember.size, ember.size)
      front.fillStyle(GOLD, alpha)
      front.fillRect(left + ember.size / 2 - 1, top + ember.size / 2 - 1, 2, 2)
    }
  }

  /** Ground puffs: frames from the cast clock, no wobble, sliding outward. */
  const updateGroundSteam = (elapsed: number, center: Point) => {
    groundSprites.forEach((sprite, index) => {
      const puff = groundPuffs[index]
      const age = elapsed - puff.start
      if (age < 0 || age >= GROUND_GROW + GROUND_HOLD + GROUND_FADE) {
        sprite.setVisible(false)
        return
      }
      const frame = Math.min(PUFF_LAST_FRAME, Math.floor(age / PUFF_FRAME_MS))
      const slide = Phaser.Math.Easing.Quadratic.Out(clamp01(age / GROUND_GROW))
      const fade = clamp01((age - GROUND_GROW - GROUND_HOLD) / GROUND_FADE)
      const spread = 0.3 + 0.7 * slide
      const swell = puff.scale * steamScale * (1 + fade * 0.12)
      sprite
        .setVisible(true)
        .setFrame(`${PUFF_KEY}/${String(frame).padStart(3, "0")}.png`)
        .setAlpha(GROUND_ALPHA * (1 - fade) ** 1.5)
        .setScale(GROUND_SCALE_X * swell, GROUND_SCALE_Y * swell)
        .setPosition(
          center.x + puff.offsetX * spread,
          center.y + puff.offsetY * spread - fade * 4
        )
    })
  }

  /**
   * Target cloud: each puff spreads in place as it ages, with a gold copy
   * just behind it; they thin out by fading.
   */
  const updateCloud = (elapsed: number, center: Point) => {
    cloudSprites.forEach((sprite, index) => {
      const rim = rimSprites[index]
      const puff = cloudPuffs[index]
      const age = elapsed - puff.start
      if (age < 0 || age >= CLOUD_LIFETIME) {
        sprite.setVisible(false)
        rim.setVisible(false)
        return
      }
      const frame = `${PUFF_KEY}/${String(
        Math.min(PUFF_LAST_FRAME, Math.floor(age / PUFF_FRAME_MS))
      ).padStart(3, "0")}.png`
      const life = age / CLOUD_LIFETIME
      const fade = clamp01((age - PUFF_GROW - CLOUD_HOLD) / CLOUD_FADE)
      const alpha = CLOUD_ALPHA * (1 - fade) ** 1.5
      const spread = 1 + 0.5 * life
      const x = center.x + puff.offsetX * spread
      const y = center.y + puff.offsetY * spread
      const scale = puff.scale * steamScale * (1 + life * 0.15)
      sprite
        .setVisible(true)
        .setFrame(frame)
        .setAlpha(alpha)
        .setScale(scale)
        .setPosition(x, y)
      rim
        .setVisible(true)
        .setFrame(frame)
        // The rim goes first so a fading puff leaves no brownish halo.
        .setAlpha(alpha * RIM_ALPHA * (1 - fade))
        .setScale(scale * RIM_SCALE)
        .setPosition(x, y)
    })
  }

  /** Brief orange-red burn tint on every enemy hit, outer ring a bit later. */
  const updateBurn = (elapsed: number) => {
    for (const victim of victims) {
      const age = elapsed - victim.start
      const alpha =
        age < 0
          ? 0
          : age < BURN_RISE
            ? (age / BURN_RISE) * BURN_PEAK
            : BURN_PEAK * (1 - clamp01((age - BURN_RISE) / BURN_FADE)) ** 2
      syncPokemonTintOverlay(victim.overlay, victim.sprite.sprite, alpha)
    }
  }
}
