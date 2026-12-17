import Phaser, { type GameObjects } from "phaser"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonRims,
  addProceduralEffect,
  clamp01,
  DURATION_UNIT_MS,
  drawEllipseArc,
  findPokemonAt,
  getPokemonAnchors,
  getSpriteFrameTimes,
  isBoardCell,
  syncPokemonRims
} from "./helpers"

const WHITE = 0xffffff
const CYAN = 0x7fe3ff
const BLUE = 0x2fa8ff
const DEEP = 0x1a5fd0

// Urshifu Rapid's Attack sprite at natural speed (1/36 s frame units): its
// strikes start on frames 2 and 5 (with their own water crescents) and on the
// kick of frame 11. Played sped up, they land ~60-110 ms after each damage tick.
const SPRITE_DURATION = 46 * DURATION_UNIT_MS
const SPRITE_STRIKES = [5, 25, 42].map((units) => units * DURATION_UNIT_MS)
const SLASH_LEAD = 60
const SLASH_SWEEP = 110
const SLASH_THIN = 160
const SLASH_TAIL_DELAY = 45

// Caster aura: blue silhouette outline (Wicked Blow's is crimson), held
// through the strikes and faded after the last one.
const AURA_GROW = 80
const AURA_FADE = 120

// Contact burst and splash droplets.
const BURST_LIFE = 150
const DROP_COUNT = 6
const DROP_LIFE = 300

// Water jet from the caster, its head reaching the target at each contact.
const JET_LEAD = 50
const JET_LIFE = JET_LEAD + 80
const JET_WIDTH = 3

// Swirl arcs circling the target after the last hit.
const SWIRL_DELAY = 20
const SWIRL_LIFE = 340

interface Slash {
  radius: number
  squash: number
  tilt: number
  from: number
  to: number
  thickness: number
  scale: number
}

// Angles in screen space (y down) before mirroring by facing.
const SLASHES: Slash[] = [
  // Over the top, swooping down toward the far side.
  {
    radius: 26,
    squash: 0.6,
    tilt: 0.5,
    from: -2.7,
    to: 0.5,
    thickness: 9,
    scale: 1
  },
  // Down the far side, like the sprite's own crescents.
  {
    radius: 26,
    squash: 0.6,
    tilt: -0.4,
    from: -2.0,
    to: 1.4,
    thickness: 9,
    scale: 1
  },
  // Wide horizontal sweep from the caster's side.
  {
    radius: 30,
    squash: 0.42,
    tilt: 0,
    from: -2.9,
    to: 0.2,
    thickness: 11,
    scale: 1.3
  }
]

interface Drop {
  angle: number
  speed: number
  size: number
  lift: number
}

function drawSlash(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  facing: number,
  slash: Slash,
  elapsed: number
) {
  const total = SLASH_SWEEP + SLASH_THIN
  if (elapsed < 0 || elapsed >= total) return
  const head = Phaser.Math.Easing.Cubic.Out(clamp01(elapsed / SLASH_SWEEP))
  const tail = Phaser.Math.Easing.Quadratic.In(
    clamp01((elapsed - SLASH_TAIL_DELAY) / (total - SLASH_TAIL_DELAY))
  )
  if (head - tail < 0.02) return
  // Thin the crescent out rather than fading it.
  const thin = 1 - clamp01((elapsed - SLASH_SWEEP) / SLASH_THIN)
  const radius = slash.radius * slash.scale
  const cos = Math.cos(slash.tilt)
  const sin = Math.sin(slash.tilt)
  const point = (r: number, a: number) => {
    const lx = Math.cos(a) * r
    const ly = Math.sin(a) * r * slash.squash
    return new Phaser.Math.Vector2(
      x + facing * (lx * cos - ly * sin),
      y + lx * sin + ly * cos
    )
  }

  const steps = 16
  const outer: Phaser.Math.Vector2[] = []
  const inner: Phaser.Math.Vector2[] = []
  const middle: Phaser.Math.Vector2[] = []
  const core: Phaser.Math.Vector2[] = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const t = Phaser.Math.Linear(tail, head, u)
    const a = Phaser.Math.Linear(slash.from, slash.to, t)
    // Thick near the head, tapering to a point at both ends.
    const profile = Math.sin(Math.PI * u) ** 0.7 * (0.45 + 0.55 * u)
    const thickness =
      (0.35 + 0.65 * thin) * profile * slash.thickness * slash.scale
    outer.push(point(radius, a))
    inner.push(point(radius - thickness, a))
    middle.push(point(radius - thickness * 0.65, a))
    core.push(point(radius - thickness * 0.3, a))
  }
  const alpha = clamp01(thin * 3)
  graphics.fillStyle(DEEP, alpha)
  graphics.fillPoints([...outer, ...inner.slice().reverse()], true)
  graphics.fillStyle(BLUE, alpha)
  graphics.fillPoints(
    [...outer, ...inner.map((p, i) => p.clone().lerp(outer[i], 0.2)).reverse()],
    true
  )
  graphics.fillStyle(CYAN, alpha)
  graphics.fillPoints([...outer, ...middle.reverse()], true)
  graphics.fillStyle(WHITE, alpha)
  graphics.fillPoints([...outer, ...core.reverse()], true)
}

function drawJet(
  graphics: GameObjects.Graphics,
  from: { x: number; y: number },
  to: { x: number; y: number },
  scale: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= JET_LIFE) return
  const head = Phaser.Math.Easing.Quadratic.Out(clamp01(elapsed / JET_LEAD))
  const tail = Phaser.Math.Easing.Quadratic.In(clamp01(elapsed / JET_LIFE))
  if (head - tail < 0.02) return
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  const nx = -dy / length
  const ny = dx / length
  const hx = from.x + dx * head
  const hy = from.y + dy * head
  const tx = from.x + dx * tail
  const ty = from.y + dy * tail
  const width = JET_WIDTH * scale
  const layers: [number, number][] = [
    [DEEP, width + 1.5],
    [CYAN, width],
    [WHITE, width * 0.45]
  ]
  for (const [color, half] of layers) {
    // Tapered from a point at the tail to a round head.
    graphics.fillStyle(color, 1)
    graphics.fillTriangle(
      hx + nx * half,
      hy + ny * half,
      hx - nx * half,
      hy - ny * half,
      tx,
      ty
    )
    graphics.fillCircle(hx, hy, half)
  }
}

function drawBurst(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  angle: number,
  scale: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= BURST_LIFE) return
  const progress = elapsed / BURST_LIFE
  const alpha = clamp01(elapsed / 20) * (1 - progress) ** 1.2
  const expansion = progress * 10 * scale

  for (let ray = 0; ray < 10; ray++) {
    const rayAngle = angle + (ray * Math.PI * 2) / 10 + 0.15
    const dx = Math.cos(rayAngle)
    const dy = Math.sin(rayAngle)
    const forward = 1 + 0.45 * Math.cos(rayAngle - angle)
    const long = ray % 2 === 0
    const inner = 4 + expansion * 0.3
    const outer = ((long ? 22 : 15) * scale + expansion) * forward
    const width = (long ? 4 : 3) * scale
    graphics.fillStyle(long ? CYAN : BLUE, alpha)
    graphics.fillTriangle(
      x + dx * inner - dy * (width + 1.5),
      y + dy * inner + dx * (width + 1.5),
      x + dx * (outer + 2),
      y + dy * (outer + 2),
      x + dx * inner + dy * (width + 1.5),
      y + dy * inner - dx * (width + 1.5)
    )
    graphics.fillStyle(WHITE, alpha)
    graphics.fillTriangle(
      x + dx * inner - dy * width * 0.6,
      y + dy * inner + dx * width * 0.6,
      x + dx * outer * 0.85,
      y + dy * outer * 0.85,
      x + dx * inner + dy * width * 0.6,
      y + dy * inner - dx * width * 0.6
    )
  }
  // Small, short white core: the rays carry the hit.
  graphics.fillStyle(WHITE, alpha * (1 - progress))
  graphics.fillCircle(x, y, 5 + expansion * 0.2)
}

function drawDrops(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  drops: Drop[],
  scale: number,
  elapsed: number
) {
  if (elapsed < 0 || elapsed >= DROP_LIFE) return
  const life = elapsed / DROP_LIFE
  const alpha = clamp01((1 - life) * 2.5)
  const position = (drop: Drop, time: number) => {
    const distance = (8 + time * drop.speed) * scale
    return {
      x: x + Math.cos(drop.angle) * distance,
      y:
        y +
        Math.sin(drop.angle) * distance -
        (drop.lift * time) / DROP_LIFE +
        0.00035 * time * time
    }
  }
  for (const drop of drops) {
    // Teardrop streak: round head leading, tapered tail along its path.
    const head = position(drop, elapsed)
    const back = position(drop, Math.max(0, elapsed - 30))
    const length = Math.hypot(head.x - back.x, head.y - back.y) || 1
    const ux = (head.x - back.x) / length
    const uy = (head.y - back.y) / length
    const size = drop.size * scale * (1 - life * 0.4)
    const tail = size * 3.2
    const tailX = head.x - ux * tail
    const tailY = head.y - uy * tail
    graphics.fillStyle(DEEP, alpha)
    graphics.fillTriangle(
      head.x - uy * (size + 1.5),
      head.y + ux * (size + 1.5),
      head.x + uy * (size + 1.5),
      head.y - ux * (size + 1.5),
      tailX - ux * 1.5,
      tailY - uy * 1.5
    )
    graphics.fillCircle(head.x, head.y, size + 1.5)
    graphics.fillStyle(CYAN, alpha)
    graphics.fillTriangle(
      head.x - uy * size,
      head.y + ux * size,
      head.x + uy * size,
      head.y - ux * size,
      tailX,
      tailY
    )
    graphics.fillCircle(head.x, head.y, size)
    graphics.fillStyle(WHITE, alpha)
    graphics.fillCircle(
      head.x + ux * size * 0.2,
      head.y + uy * size * 0.2,
      size * 0.5
    )
  }
}

export const surgingStrikesAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  pokemonsOnBoard,
  targetX,
  targetY,
  flip,
  delay = 0
}) => {
  if (!isBoardCell(positionX, positionY)) return
  const hasTarget =
    isBoardCell(targetX, targetY) &&
    !(positionX === targetX && positionY === targetY)

  const [casterCellX, casterCellY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )
  const [targetCellX, targetCellY] = hasTarget
    ? transformEntityCoordinates(targetX, targetY, flip)
    : [casterCellX, casterCellY]
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const target = hasTarget
    ? findPokemonAt(pokemonsOnBoard, targetX, targetY)
    : undefined
  const casterFallback = { x: casterCellX, y: casterCellY }
  const targetFallback = { x: targetCellX, y: targetCellY }

  const casterAnchors = getPokemonAnchors(caster, casterFallback)
  const targetAnchors = getPokemonAnchors(target, targetFallback)
  const strikeAngle = Math.atan2(
    targetAnchors.y - casterAnchors.y,
    targetAnchors.x - casterAnchors.x
  )
  const facing = targetAnchors.x < casterAnchors.x - 1 ? -1 : 1

  // Contact times following the caster's sprite strikes, sped up like it.
  const contacts = getSpriteFrameTimes(
    caster,
    Ability.SURGING_STRIKES,
    SPRITE_DURATION,
    SPRITE_STRIKES
  )
  const lastContact = contacts[contacts.length - 1]
  const swirlStart = lastContact + SWIRL_DELAY
  const swirlEnd = swirlStart + SWIRL_LIFE

  const splashes: Drop[][] = contacts.map(() =>
    Array.from({ length: DROP_COUNT }, (_, index) => ({
      angle:
        strikeAngle +
        ((index / (DROP_COUNT - 1)) * 2 - 1) * 1.1 +
        Phaser.Math.FloatBetween(-0.15, 0.15),
      speed: Phaser.Math.FloatBetween(0.08, 0.13),
      size: Phaser.Math.FloatBetween(2, 3),
      lift: Phaser.Math.FloatBetween(6, 14)
    }))
  )

  const rims = addPokemonRims(scene, caster, [
    { tint: BLUE, radius: 4, alpha: 0.75 },
    { tint: DEEP, radius: 2, alpha: 0.85 }
  ])

  const [front] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON] as const,
    duration: swirlEnd,
    delay,
    companions: rims.map(({ overlay }) => overlay),
    onUpdate: (elapsed) => {
      const aura =
        clamp01(elapsed / AURA_GROW) *
        (1 - clamp01((elapsed - lastContact) / AURA_FADE))
      syncPokemonRims(
        rims,
        caster?.sprite,
        aura,
        (rim) => rim.radius * (1 + 0.3 * Math.sin(elapsed / 60 + rim.angle * 2))
      )

      if (!hasTarget) return

      const hit = getPokemonAnchors(target, targetFallback)
      const slashY = Phaser.Math.Linear(hit.y, hit.center, 0.6)
      const burstX = hit.x - Math.cos(strikeAngle) * 4
      const burstY = hit.y - 12

      const body = getPokemonAnchors(caster, casterFallback)
      const jetFrom = {
        x: body.x + Math.cos(strikeAngle) * 10,
        y: Phaser.Math.Linear(body.y, body.center, 0.6)
      }
      const jetTo = { x: burstX, y: burstY }

      contacts.forEach((contact, index) => {
        const slash = SLASHES[index]
        drawJet(
          front,
          jetFrom,
          jetTo,
          slash.scale,
          elapsed - (contact - JET_LEAD)
        )
        drawSlash(
          front,
          hit.x,
          slashY,
          facing,
          slash,
          elapsed - (contact - SLASH_LEAD)
        )
        drawBurst(
          front,
          burstX,
          burstY,
          strikeAngle,
          slash.scale,
          elapsed - contact
        )
        drawDrops(
          front,
          burstX,
          burstY,
          splashes[index],
          slash.scale,
          elapsed - contact
        )
      })

      // Swirl arcs circling the target.
      if (elapsed >= swirlStart) {
        const progress = clamp01((elapsed - swirlStart) / SWIRL_LIFE)
        const alpha =
          clamp01(progress * 6) * (1 - clamp01((progress - 0.45) / 0.55)) ** 1.2
        const radiusX = 24 + Phaser.Math.Easing.Quadratic.Out(progress) * 10
        const spin = -facing * elapsed * 0.012
        for (let arc = 0; arc < 2; arc++) {
          const start = spin + arc * Math.PI
          const y = slashY - 4 + arc * 6
          drawEllipseArc(
            front,
            hit.x,
            y,
            radiusX,
            radiusX * 0.45,
            start,
            start + 1.6,
            DEEP,
            alpha * 0.9,
            6.5,
            10
          )
          drawEllipseArc(
            front,
            hit.x,
            y,
            radiusX,
            radiusX * 0.45,
            start,
            start + 1.6,
            arc === 0 ? WHITE : CYAN,
            alpha,
            4,
            10
          )
        }
      }
    }
  })
}
