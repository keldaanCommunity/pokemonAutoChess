import Phaser, { type GameObjects } from "phaser"
import { CELL_HEIGHT, CELL_WIDTH } from "../../../../../config"
import { AbilityConfigs } from "../../../../../config/game/abilities"
import {
  getAbilityAnimTimeScale,
  getAttackSpeed
} from "../../../../../config/game/ability-animation-speed"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getBoardBounds,
  getPokemonAnchors,
  getSpriteVerticalAnchors,
  isBoardCell
} from "./helpers"

// the Hop apex, as a fraction of the landing time
const SPEED_LINES_START = 0.72
const AFTERMATH_DURATION = 620
const DUST_DURATION = 450
const SHOCKWAVE_DURATION = 340
const SHOCKWAVE_RADIUS = 150
const SPIKE_DURATION = 210
const STEEL_WHITE = 0xf6f4ee
const STEEL_OUTLINE = 0x8e97a4
const ROCK_COLORS = [0x6f6b66, 0x8d8882, 0x5c5854]
const ROCK_OUTLINE = 0x34312e
const DUST_COLORS = [0xf0eee9, 0xdcd9d3, 0xc6c2bb]
const CRACK_COLOR = 0x26231f
const CRACK_EDGE = 0x8d8882
const CRACK_HOLD = 260
const CRACK_FADE = 160
const LANDING_PUFF_DURATION = 220

function drawSpeedLines(
  g: GameObjects.Graphics,
  lines: { offsetX: number; delay: number; length: number }[],
  x: number,
  bodyTop: number,
  t: number,
  impact: number
) {
  const start = impact * SPEED_LINES_START
  for (const line of lines) {
    const lineStart = start + (impact - start) * line.delay
    const age = t - lineStart
    const duration = impact - lineStart
    if (age < 0 || age > duration + 60) continue
    const progress = clamp01(age / duration)
    const retract = clamp01((age - duration) / 60)
    const alpha = clamp01(age / 30) * (1 - retract)
    // trail above the falling body, then collapse onto it at the landing
    const head = bodyTop + 12
    const length = line.length * (0.6 + 0.4 * progress) * (1 - retract)
    const tail = head - length
    const lx = x + line.offsetX
    g.lineStyle(5, STEEL_OUTLINE, alpha * 0.8)
    g.lineBetween(lx, tail, lx, head)
    g.lineStyle(3, 0xffffff, alpha)
    g.lineBetween(lx, tail, lx, head)
  }
}

function drawCracks(
  g: GameObjects.Graphics,
  cracks: { x: number; y: number }[][],
  x: number,
  y: number,
  age: number
) {
  if (age < 0 || age > CRACK_HOLD + CRACK_FADE) return
  const grow = Phaser.Math.Easing.Cubic.Out(clamp01(age / 70))
  const alpha = clamp01((CRACK_HOLD + CRACK_FADE - age) / CRACK_FADE)
  for (const crack of cracks) {
    const points = crack.map(
      (point) => new Phaser.Math.Vector2(x + point.x * grow, y + point.y * grow)
    )
    g.lineStyle(2, CRACK_EDGE, alpha * 0.9)
    g.strokePoints(
      points.map((point) => new Phaser.Math.Vector2(point.x, point.y + 1.5)),
      false
    )
    g.lineStyle(3, CRACK_COLOR, alpha)
    g.strokePoints(points, false)
  }
}

function drawShockwave(
  g: GameObjects.Graphics,
  x: number,
  y: number,
  jaggedness: number[],
  age: number
) {
  if (age < 0 || age > SHOCKWAVE_DURATION) return
  const p = age / SHOCKWAVE_DURATION
  const radius =
    SHOCKWAVE_RADIUS * (0.22 + 0.78 * Phaser.Math.Easing.Cubic.Out(p))
  const alpha = p < 0.55 ? 1 : (1 - (p - 0.55) / 0.45) ** 2
  const ratio = GROUND_EFFECT_HEIGHT_RATIO
  const band = 9 * (1 - p) + 3

  const outer: Phaser.Math.Vector2[] = []
  const inner: Phaser.Math.Vector2[] = []
  jaggedness.forEach((spike, i) => {
    const angle = (i / jaggedness.length) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const out = radius + (i % 2 === 0 ? spike * (1 - p * 0.5) : 0)
    outer.push(new Phaser.Math.Vector2(x + cos * out, y + sin * out * ratio))
    inner.push(
      new Phaser.Math.Vector2(
        x + cos * (radius - band),
        y + sin * (radius - band) * ratio
      )
    )
  })

  g.lineStyle(2, STEEL_OUTLINE, alpha * 0.9)
  g.strokePoints(outer, true)
  g.fillStyle(STEEL_WHITE, alpha * 0.95)
  for (let i = 0; i < outer.length; i++) {
    const next = (i + 1) % outer.length
    g.fillTriangle(
      outer[i].x,
      outer[i].y,
      outer[next].x,
      outer[next].y,
      inner[i].x,
      inner[i].y
    )
    g.fillTriangle(
      outer[next].x,
      outer[next].y,
      inner[next].x,
      inner[next].y,
      inner[i].x,
      inner[i].y
    )
  }
}

function drawFlash(g: GameObjects.Graphics, x: number, y: number, age: number) {
  if (age < 0 || age > 110) return
  const p = age / 110
  const alpha = (1 - p) ** 3
  const rx = 40 + 30 * p
  g.fillStyle(0xffffff, alpha * 0.9)
  g.fillEllipse(x, y, rx * 2, rx * 2 * GROUND_EFFECT_HEIGHT_RATIO)
}

function drawSpikes(
  g: GameObjects.Graphics,
  spikes: { angle: number; height: number; width: number; offset: number }[],
  x: number,
  y: number,
  age: number
) {
  if (age < 0 || age > SPIKE_DURATION) return
  const grow = Phaser.Math.Easing.Back.Out(clamp01(age / 60))
  const fade = clamp01((SPIKE_DURATION - age) / 110)
  for (const spike of spikes) {
    const height = spike.height * grow * (0.55 + 0.45 * fade)
    const dx = Math.sin(spike.angle)
    const dy = -Math.cos(spike.angle)
    const nx = -dy
    const ny = dx
    const baseX = x + spike.offset
    const baseY = y - 4
    const tipX = baseX + dx * height
    const tipY = baseY + dy * height
    const notchX = baseX + dx * height * 0.55 + nx * spike.width * 0.7
    const notchY = baseY + dy * height * 0.55 + ny * spike.width * 0.7
    const points = [
      new Phaser.Math.Vector2(
        baseX - nx * spike.width,
        baseY - ny * spike.width
      ),
      new Phaser.Math.Vector2(tipX, tipY),
      new Phaser.Math.Vector2(notchX, notchY),
      new Phaser.Math.Vector2(
        baseX + nx * spike.width,
        baseY + ny * spike.width
      )
    ]
    g.fillStyle(STEEL_WHITE, fade)
    g.fillPoints(points, true)
    g.lineStyle(1.5, STEEL_OUTLINE, fade)
    g.strokePoints(points, true)
  }
}

export const heavySlamAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  pokemonsOnBoard,
  flip,
  delay = 0,
  data
}) => {
  if (!isBoardCell(positionX, positionY)) return

  const [cellX, cellY] = transformEntityCoordinates(positionX, positionY, flip)
  const caster = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  // the server sends the landing time it uses for the damage; the viewer has
  // no payload, so it computes the same value from the caster's speed
  const { hopDuration, landingTime } = AbilityConfigs[Ability.HEAVY_SLAM]
  const impact =
    typeof data?.impactDelay === "number"
      ? data.impactDelay
      : landingTime /
        getAbilityAnimTimeScale(
          hopDuration,
          getAttackSpeed(
            caster?.pokemon.speed ?? 0,
            caster !== undefined &&
              "status" in caster.pokemon &&
              caster.pokemon.status.paralysis
          ),
          Ability.HEAVY_SLAM
        )
  const { x, y, top } = getPokemonAnchors(caster, { x: cellX, y: cellY })
  const bounds = getBoardBounds(flip, 10)

  const lines = [-32, -18, 0, 18, 32].map((offsetX, i) => ({
    offsetX: offsetX + Phaser.Math.FloatBetween(-3, 3),
    delay: [0.15, 0, 0.3, 0.08, 0.22][i],
    length: Phaser.Math.FloatBetween(34, 50)
  }))
  const jaggedness = Array.from({ length: 36 }, () =>
    Phaser.Math.FloatBetween(6, 18)
  )
  const spikes = Array.from({ length: 7 }, (_, i) => {
    const side = (i - 3) / 3
    return {
      angle: side * 1.1 + Phaser.Math.FloatBetween(-0.08, 0.08),
      height: (1 - Math.abs(side) * 0.45) * Phaser.Math.FloatBetween(48, 64),
      width: Phaser.Math.FloatBetween(5, 7),
      offset: side * 26
    }
  })
  const cracks = Array.from({ length: 6 }, (_, i) => {
    let angle = (i / 6) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.3, 0.3)
    return [16, 30, Phaser.Math.FloatBetween(42, 54)].map((radius) => {
      angle += Phaser.Math.FloatBetween(-0.22, 0.22)
      return {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * GROUND_EFFECT_HEIGHT_RATIO
      }
    })
  })
  // one rock lands on each adjacent cell so every hit row gets a cue
  const neighbors = [-1, 0, 1]
    .flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy]))
    .filter(([dx, dy]) => dx !== 0 || dy !== 0)
  const rocks = Array.from({ length: 12 }, (_, i) => {
    const neighbor = neighbors[i]
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2)
    const distance = Phaser.Math.FloatBetween(50, 80)
    const reach = Phaser.Math.FloatBetween(0.8, 0.95)
    return {
      landing: neighbor !== undefined,
      dx: neighbor
        ? neighbor[0] * CELL_WIDTH * reach
        : Math.cos(angle) * distance,
      dy: neighbor
        ? neighbor[1] * CELL_HEIGHT * reach
        : Math.sin(angle) * distance * GROUND_EFFECT_HEIGHT_RATIO,
      height: Phaser.Math.FloatBetween(22, 42),
      size: Phaser.Math.FloatBetween(4, 6),
      rotation: Phaser.Math.FloatBetween(0, Math.PI),
      spin: Phaser.Math.FloatBetween(-0.012, 0.012),
      delay: Phaser.Math.FloatBetween(0, 40),
      duration: Phaser.Math.FloatBetween(260, 320),
      color: ROCK_COLORS[i % ROCK_COLORS.length],
      phase: Phaser.Math.FloatBetween(0, Math.PI * 2)
    }
  })
  const puffs = Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.2, 0.2)
    const ring = i % 2 === 0 ? 0.62 : 0.92
    return {
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      start: SHOCKWAVE_RADIUS * ring * Phaser.Math.FloatBetween(0.85, 1.05),
      drift: Phaser.Math.FloatBetween(14, 26),
      rx: Phaser.Math.FloatBetween(16, 24),
      ry: Phaser.Math.FloatBetween(10, 14),
      delay: 40 + ring * 90 + Phaser.Math.FloatBetween(0, 40),
      color: DUST_COLORS[i % DUST_COLORS.length],
      phase: Phaser.Math.FloatBetween(0, Math.PI * 2)
    }
  })

  const [ground, dust, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.ABILITY_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration: impact + AFTERMATH_DURATION,
    delay,
    onUpdate: (t) => {
      const age = t - impact
      const bodyTop = getSpriteVerticalAnchors(caster?.sprite)?.top ?? top
      drawSpeedLines(dust, lines, x, bodyTop, t, impact)
      drawFlash(ground, x, y, age)
      drawCracks(ground, cracks, x, y, age)
      drawShockwave(ground, x, y, jaggedness, age)
      drawSpikes(dust, spikes, x, y, age)

      for (const puff of puffs) {
        const life = age - puff.delay
        const lifetime = DUST_DURATION
        if (life < 0 || life >= lifetime) continue
        const p = life / lifetime
        const spread =
          puff.start + puff.drift * Phaser.Math.Easing.Quadratic.Out(p)
        const px = x + puff.cos * spread
        const py = y + puff.sin * spread * GROUND_EFFECT_HEIGHT_RATIO - p * 6
        if (!bounds.contains(px, py)) continue
        const grow = 0.6 + 0.4 * Phaser.Math.Easing.Cubic.Out(clamp01(p * 3))
        const alpha = clamp01(life / 50) * (1 - p) ** 1.3
        drawSmokeCloud(
          dust,
          px,
          py,
          puff.rx * grow,
          puff.ry * grow,
          puff.color,
          alpha,
          puff.phase + p * 2
        )
      }

      for (const rock of rocks) {
        const life = age - rock.delay
        const landedFor = life - rock.duration
        if (
          rock.landing &&
          landedFor >= 0 &&
          landedFor < LANDING_PUFF_DURATION &&
          bounds.contains(x + rock.dx, y + rock.dy)
        ) {
          const p = landedFor / LANDING_PUFF_DURATION
          const grow = 0.55 + 0.45 * Phaser.Math.Easing.Cubic.Out(p)
          const alpha = clamp01(landedFor / 40) * (1 - p) ** 1.5
          for (const side of [-1, 1]) {
            drawSmokeCloud(
              dust,
              x + rock.dx + side * (6 + 10 * p),
              y + rock.dy - 2 - 4 * p,
              13 * grow,
              8 * grow,
              DUST_COLORS[side > 0 ? 0 : 1],
              alpha,
              rock.phase + side + p
            )
          }
        }
        if (life < 0 || life >= rock.duration) continue
        const p = life / rock.duration
        const px = x + rock.dx * p
        const py = y - 6 + rock.dy * p - Math.sin(p * Math.PI) * rock.height
        const alpha = clamp01((1 - p) / 0.25)
        const angle = rock.rotation + life * rock.spin
        const points = [0, 1, 2, 3].map((k) => {
          const a = angle + (k * Math.PI) / 2 + (k % 2) * 0.35
          const r = rock.size * (k % 2 ? 0.75 : 1)
          return new Phaser.Math.Vector2(
            px + Math.cos(a) * r,
            py + Math.sin(a) * r
          )
        })
        front.fillStyle(rock.color, alpha)
        front.fillPoints(points, true)
        front.lineStyle(1.5, ROCK_OUTLINE, alpha)
        front.strokePoints(points, true)
      }
    }
  })
}
