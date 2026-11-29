import Phaser from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { randomBetween } from "../../../../../utils/random"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import type { DebugScene } from "../../scenes/debug-scene"
import type GameScene from "../../scenes/game-scene"
import type PokemonSprite from "../pokemon-sprite"
import { followDashMovement } from "./helpers"

const WHITE = 0xffffff
const SILVER = 0xc9d3df
const COOL_GRAY = 0x8e9aab
const CYAN_WHITE = 0xa9e9ff

type SteelTarget = { x: number; y: number }

type PendingCell = { x: number; y: number; distance: number; fired: boolean }

function isSteelTarget(value: unknown): value is SteelTarget {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as SteelTarget).x === "number" &&
    typeof (value as SteelTarget).y === "number"
  )
}

// Brief metallic gleam on the caster: a white sheen pulse with thin silver
// streaks fanning out from the wings.
function spawnGleam(scene: GameScene | DebugScene, x: number, y: number) {
  const gleam = scene.add.graphics({ x, y: y - 12 })
  gleam.setDepth(DEPTH.BOARD_EFFECT_POKEMON_LEVEL)
  gleam.setAlpha(0)
  scene.abilitiesVfxGroup?.add(gleam)

  gleam.fillStyle(WHITE, 0.35)
  gleam.fillEllipse(0, 0, 56, 26)
  gleam.fillStyle(SILVER, 0.85)
  // tapered streaks radiating upward and outward
  const streaks: [number, number, number][] = [
    [-38, -34, 3],
    [-14, -42, 2.5],
    [12, -40, 3],
    [34, -30, 2.5]
  ]
  for (const [sx, sy, w] of streaks) {
    const angle = Math.atan2(sy, sx)
    const perp = angle + Math.PI / 2
    const tipX = Math.cos(angle) * Math.hypot(sx, sy) * 1.35
    const tipY = Math.sin(angle) * Math.hypot(sx, sy) * 1.35
    gleam.fillTriangle(
      sx + Math.cos(perp) * w,
      sy + Math.sin(perp) * w,
      sx - Math.cos(perp) * w,
      sy - Math.sin(perp) * w,
      tipX,
      tipY
    )
  }

  scene.tweens.add({
    targets: gleam,
    alpha: { from: 0, to: 0.9 },
    duration: 110,
    yoyo: true,
    hold: 60,
    ease: Phaser.Math.Easing.Quadratic.Out,
    onComplete: () => gleam.destroy()
  })
}

// Metallic slash streak trailing behind the caster along the dash.
function spawnDashTrail(
  scene: GameScene | DebugScene,
  x: number,
  y: number,
  angle: number
) {
  const streak = scene.add.graphics()
  streak.setPosition(x, y + 4)
  streak.setRotation(angle)
  streak.setDepth(DEPTH.HIT_FX_BELOW_POKEMON)
  streak.setAlpha(0.95)
  scene.abilitiesVfxGroup?.add(streak)

  const wing = (scale: number, color: number, alpha: number) => {
    streak.fillStyle(color, alpha)
    streak.fillTriangle(
      6 * scale,
      -2 * scale,
      -34 * scale,
      -7 * scale,
      -26 * scale,
      4 * scale
    )
    streak.fillTriangle(
      6 * scale,
      2 * scale,
      -26 * scale,
      4 * scale,
      -18 * scale,
      12 * scale
    )
  }
  wing(1, COOL_GRAY, 0.5)
  wing(0.85, SILVER, 0.8)
  wing(0.55, WHITE, 0.95)

  scene.tweens.add({
    targets: streak,
    alpha: 0,
    scaleX: 0.7,
    duration: randomBetween(200, 280),
    ease: Phaser.Math.Easing.Quadratic.Out,
    onComplete: () => streak.destroy()
  })
}

// White-cyan four-point star flash at a hit cell (Sword/Shield-style contact).
function spawnImpact(scene: GameScene | DebugScene, x: number, y: number) {
  const flash = scene.add.graphics({ x, y: y - 10 })
  flash.setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
  scene.abilitiesVfxGroup?.add(flash)

  const star = (scale: number, color: number, alpha: number) => {
    const h = 26 * scale
    const w = 5 * scale
    flash.fillStyle(color, alpha)
    flash.fillTriangle(0, -h, -w, 0, w, 0)
    flash.fillTriangle(0, h, -w, 0, w, 0)
    flash.fillTriangle(-h, 0, 0, -w, 0, w)
    flash.fillTriangle(h, 0, 0, -w, 0, w)
  }
  star(1.25, CYAN_WHITE, 0.55)
  star(1, WHITE, 0.95)
  flash.setScale(0.4)

  scene.tweens.add({
    targets: flash,
    scale: 1.15,
    alpha: 0,
    duration: 330,
    ease: Phaser.Math.Easing.Quadratic.Out,
    onComplete: () => flash.destroy()
  })
}

// White feather wisps drifting outward and down at a hit cell.
function spawnFeathers(scene: GameScene | DebugScene, x: number, y: number) {
  for (let i = 0; i < 5; i++) {
    const feather = scene.add.sprite(
      x + randomBetween(-16, 16),
      y - 10 + randomBetween(-10, 10),
      "abilities",
      `STEEL_WING/${String(randomBetween(18, 33)).padStart(3, "0")}.png`
    )
    feather.setScale(randomBetween(10, 16) / 10)
    feather.setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
    scene.abilitiesVfxGroup?.add(feather)
    scene.tweens.add({
      targets: feather,
      x: feather.x + randomBetween(-38, 38),
      y: feather.y + randomBetween(18, 44),
      angle: randomBetween(-70, 70),
      alpha: 0,
      duration: randomBetween(500, 700),
      ease: Phaser.Math.Easing.Sine.Out,
      onComplete: () => feather.destroy()
    })
  }
}

// Impacts follow the dash instead of firing upfront: each hit cell flashes
// when the caster actually crosses it. When no real movement runs (sprite
// viewer, replays), a distance-ordered staggered fallback keeps the
// progression readable across the whole dash instead of one burst at t=0.
function scheduleImpacts(
  args: AbilityAnimationArgs,
  scene: GameScene | DebugScene,
  cells: [number, number][]
): (x: number, y: number, time: number, running: boolean) => void {
  if (cells.length === 0) return () => {}

  const [startX, startY] = transformEntityCoordinates(
    args.positionX,
    args.positionY,
    args.flip
  )
  const pending: PendingCell[] = cells
    .map(([x, y]) => ({
      x,
      y,
      distance: Math.hypot(x - startX, y - startY),
      fired: false
    }))
    .sort((a, b) => a.distance - b.distance)

  const fire = (cell: PendingCell) => {
    if (cell.fired) return
    cell.fired = true
    spawnImpact(scene, cell.x, cell.y)
    spawnFeathers(scene, cell.x, cell.y)
  }
  const fireRemaining = (staggerMs: number) => {
    let delay = 0
    for (const cell of pending) {
      if (cell.fired) continue
      scene.time.delayedCall(delay, () => fire(cell))
      delay += staggerMs
    }
  }

  const casterSprite =
    args.pokemonsOnBoard.find(
      (pokemon) =>
        pokemon.positionX === args.positionX &&
        pokemon.positionY === args.positionY
    ) ??
    args.pokemonsOnBoard.reduce<PokemonSprite | undefined>(
      (closest, pokemon) => {
        if (!closest) return pokemon
        return Math.hypot(pokemon.x - startX, pokemon.y - startY) <
          Math.hypot(closest.x - startX, closest.y - startY)
          ? pokemon
          : closest
      },
      undefined
    )
  if (!casterSprite) {
    pending.forEach((cell, i) =>
      scene.time.delayedCall(220 + i * 170, () => fire(cell))
    )
    return () => {}
  }

  let movementSeen = false
  let dashDone = false
  const noMovementTimer = scene.time.delayedCall(300, () => {
    if (!movementSeen) fireRemaining(170)
  })

  return (x, y, _time, running) => {
    if (dashDone) return
    if (running) {
      if (!movementSeen) {
        movementSeen = true
        scene.time.removeEvent(noMovementTimer)
      }
      for (const cell of pending) {
        if (
          !cell.fired &&
          Math.hypot(x - cell.x, y - cell.y) <= CELL_WIDTH * 0.8
        ) {
          fire(cell)
        }
      }
    } else if (movementSeen) {
      dashDone = true
      fireRemaining(90)
    }
  }
}

export const steelWingAnimation: AbilityAnimation = (args) => {
  const { scene, positionX, positionY, flip, data } = args
  const [casterX, casterY] = transformEntityCoordinates(
    positionX,
    positionY,
    flip
  )

  spawnGleam(scene, casterX, casterY)

  const targets: SteelTarget[] = Array.isArray(data?.targets)
    ? data.targets.filter(isSteelTarget)
    : []
  const cells = targets.map(
    ({ x, y }) => transformEntityCoordinates(x, y, flip) as [number, number]
  )
  const onDashFrame = scheduleImpacts(args, scene, cells)
  followDashMovement(
    args,
    (x, y, angle) => spawnDashTrail(scene, x, y, angle),
    onDashFrame
  )
}
