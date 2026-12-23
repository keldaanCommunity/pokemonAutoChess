import assert from "node:assert/strict"
import test from "node:test"
import delays from "../public/src/assets/pokemons/delays.json"
import {
  getAttackAnimDuration,
  getAttackAnimTicks,
  getAttackDuration,
  getAttackHitDelay,
  MAX_ATTACK_ANIM_SLOWDOWN,
  POKEMON_ANIM_FPS
} from "./attack-timings"

// Not in delays.json: 18 ticks before the hit out of 36, i.e. 1000 ms at natural speed.
const UNKNOWN_INDEX = "unknown-index"

test("uses the middle of a 36-tick animation when a Pokémon has no timing", () => {
  assert.deepEqual(getAttackAnimTicks(UNKNOWN_INDEX), { d: 18, t: 36 })
})

test("slow attacks play the animation at its natural speed, then wait", () => {
  const attackDuration = getAttackDuration(0)
  const natural = (36 * 1000) / POKEMON_ANIM_FPS
  assert.ok(attackDuration > natural * MAX_ATTACK_ANIM_SLOWDOWN)
  assert.equal(
    getAttackAnimDuration(UNKNOWN_INDEX, attackDuration),
    natural * MAX_ATTACK_ANIM_SLOWDOWN
  )
  assert.equal(
    getAttackHitDelay(UNKNOWN_INDEX, attackDuration),
    (natural * MAX_ATTACK_ANIM_SLOWDOWN) / 2
  )
})

test("fast attacks speed the animation up to fit the attack", () => {
  const attackDuration = 500
  assert.equal(getAttackAnimDuration(UNKNOWN_INDEX, attackDuration), 500)
  assert.equal(getAttackHitDelay(UNKNOWN_INDEX, attackDuration), 250)
})

test("the hit is no longer capped at half of the attack", () => {
  const [index, { d, t }] = Object.entries(
    delays as Record<string, { d: number; t: number }>
  ).find(([, delay]) => delay.d / delay.t > 0.6)!
  const attackDuration = 300
  assert.ok(getAttackAnimDuration(index, attackDuration) === attackDuration)
  assert.equal(getAttackHitDelay(index, attackDuration), (300 * d) / t)
})

test("a Pokémon whose hit frame is 0 hits at the start of its animation (45b3e450d)", () => {
  const [index] = Object.entries(
    delays as Record<string, { d: number; t: number }>
  ).find(([, delay]) => delay.d === 0)!

  assert.equal(getAttackAnimTicks(index).d, 0)
  assert.equal(getAttackHitDelay(index, 500), 0)
})
