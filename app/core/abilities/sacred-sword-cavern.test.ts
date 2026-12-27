import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { AttackType, Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { PeriodicEffect } from "../effects/effect"
import type { PokemonEntity } from "../pokemon-entity"
import { createTestBattle, type TestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/** Runs the periodic effects of a unit, as its state update does. */
function runEffects(battle: TestBattle, unit: PokemonEntity, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 50) {
    unit.effectsSet.forEach((effect) => {
      if (effect instanceof PeriodicEffect) {
        effect.update(50, unit, battle.board)
      }
    })
  }
}

/** A unit that survives several slashes, with defenses that true damage ignores. */
function spawnDummy(battle: TestBattle, x: number, y: number) {
  const dummy = battle.spawn(Pkm.SNORLAX, x, y, Team.RED_TEAM)
  dummy.maxHP = 1000
  dummy.hp = 1000
  dummy.def = 50
  dummy.speDef = 50
  return dummy
}

/** Terrakion in (3, 1) with an enemy in front of it, in (3, 2). */
function setUp(ap = 0) {
  const battle = createTestBattle()
  const terrakion = battle.spawn(Pkm.TERRAKION, 3, 1, Team.BLUE_TEAM, { ap })
  terrakion.maxHP = 10000
  terrakion.hp = 10000
  // with the 15 DEF of the effect, half of the physical damage is blocked
  terrakion.def = 5
  terrakion.speDef = 20
  const target = spawnDummy(battle, 3, 2)
  terrakion.setTarget(target)
  const cast = () =>
    AbilityStrategies[Ability.SACRED_SWORD_CAVERN].process(
      terrakion,
      battle.board,
      target,
      false
    )
  /** During the effect, Terrakion receives a hit that its DEF reduces by this amount. */
  const block = (amount: number) => {
    const before = terrakion.physicalDamageReduced
    battle.damage(terrakion, amount * 2, AttackType.PHYSICAL)
    assert.equal(terrakion.physicalDamageReduced - before, amount)
  }
  return { battle, terrakion, target, cast, block }
}

const damageTaken = (unit: PokemonEntity) => 1000 - unit.hp

test("Terrakion taunts the adjacent enemies only", () => {
  const { battle, terrakion, target, cast } = setUp()
  const ally = battle.spawn(Pkm.SNORLAX, 7, 1, Team.BLUE_TEAM)
  const adjacent = spawnDummy(battle, 2, 0)
  const far = spawnDummy(battle, 5, 1)
  for (const enemy of [target, adjacent, far]) enemy.setTarget(ally)

  cast()

  assert.equal(target.targetEntityId, terrakion.id)
  assert.equal(adjacent.targetEntityId, terrakion.id)
  assert.equal(far.targetEntityId, ally.id)
})

test("Terrakion gains 15 DEF for 3 seconds, whatever its AP", () => {
  for (const ap of [0, 100]) {
    const { battle, terrakion, cast } = setUp(ap)

    cast()
    assert.equal(terrakion.def, 20)
    assert.equal(terrakion.speDef, 20)
    runEffects(battle, terrakion, 2950)
    assert.equal(terrakion.def, 20)
    runEffects(battle, terrakion, 50)
    assert.equal(terrakion.def, 5)
  }
})

test("Terrakion does not lose DEF when it resurrects during the effect", () => {
  const { battle, terrakion, cast } = setUp()
  terrakion.resurrect()
  const { def } = terrakion

  cast()
  assert.equal(terrakion.def, def + 15)
  terrakion.status.resurrecting = true
  runEffects(battle, terrakion, 2000)
  terrakion.status.resurrecting = false
  terrakion.resurrect()
  assert.equal(terrakion.def, def)
  runEffects(battle, terrakion, 1000)

  assert.equal(terrakion.def, def)
})

test("the DEF, the slash and its minimum damage scale with the stars", () => {
  for (const { stars, def, slash, minimum } of [
    { stars: 1, def: 5, slash: 0.2, minimum: 20 },
    { stars: 2, def: 10, slash: 0.35, minimum: 35 },
    { stars: 3, def: 15, slash: 0.5, minimum: 50 },
    { stars: 4, def: 30, slash: 1, minimum: 100 },
    { stars: 5, def: 30, slash: 1, minimum: 100 }
  ]) {
    for (const hit of [0, 1000]) {
      const { battle, terrakion, target, cast } = setUp()
      terrakion.stars = stars

      cast()
      const message = `${stars} stars, hit of ${hit}`
      assert.equal(terrakion.def, 5 + def, message)
      if (hit) battle.damage(terrakion, hit, AttackType.PHYSICAL)
      const blocked = terrakion.physicalDamageReduced
      runEffects(battle, terrakion, 3000)

      assert.equal(terrakion.def, 5, message)
      const damage = hit ? Math.ceil(slash * blocked) : minimum
      assert.ok(damage >= minimum)
      assert.equal(damageTaken(target), damage, message)
    }
  }
})

test("after 3 seconds, Terrakion slashes for 50% of the physical damage it blocked, at least 50, as true damage", () => {
  for (const { ap, blocked, damage } of [
    { ap: 0, blocked: 0, damage: 50 },
    { ap: 0, blocked: 80, damage: 50 },
    { ap: 0, blocked: 300, damage: 150 },
    // AP scales the percentage, but not the minimum damage
    { ap: 100, blocked: 0, damage: 50 },
    { ap: 100, blocked: 80, damage: 80 },
    { ap: 100, blocked: 300, damage: 300 }
  ]) {
    const { battle, terrakion, target, cast, block } = setUp(ap)
    // neither the hits before the cast nor the special damage count
    battle.damage(terrakion, 1000, AttackType.PHYSICAL)
    cast()
    battle.damage(terrakion, 1000, AttackType.SPECIAL)
    assert.equal(terrakion.specialDamageReduced, 500)
    if (blocked) block(blocked)
    runEffects(battle, terrakion, 2950)
    assert.equal(damageTaken(target), 0)
    runEffects(battle, terrakion, 50)

    const message = `${ap} AP, ${blocked} physical damage blocked`
    assert.equal(damageTaken(target), damage, message)
    runEffects(battle, terrakion, 6000)
    assert.equal(damageTaken(target), damage, `${message}: a single slash`)
  }
})

test("Terrakion's slash hits the enemies in a 2-tile range cone", () => {
  const { battle, terrakion, target, cast } = setUp()
  const ally = battle.spawn(Pkm.SNORLAX, 2, 2, Team.BLUE_TEAM)
  const allyHP = ally.hp
  const inCone = [target, ...[1, 5].map((x) => spawnDummy(battle, x, 3))]
  const outOfCone = [
    spawnDummy(battle, 2, 1), // on the side
    spawnDummy(battle, 3, 0), // behind
    spawnDummy(battle, 3, 4) // too far
  ]

  cast()
  runEffects(battle, terrakion, 3000)

  assert.deepEqual(inCone.map(damageTaken), [50, 50, 50])
  assert.deepEqual(outOfCone.map(damageTaken), [0, 0, 0])
  assert.equal(ally.hp, allyHP)
})

test("Terrakion slashes the nearest enemy when its target is gone", () => {
  const { battle, terrakion, target, cast } = setUp()
  const behind = spawnDummy(battle, 3, 0)

  cast()
  battle.knockOut(target)
  runEffects(battle, terrakion, 3000)

  assert.equal(damageTaken(behind), 50)
})

test("casting again before the end of the effect slashes early and resets the effect", () => {
  const { battle, terrakion, target, cast, block } = setUp()
  cast()
  block(200)
  runEffects(battle, terrakion, 2000)
  assert.equal(damageTaken(target), 0)

  cast()
  assert.equal(damageTaken(target), 100, "early slash")
  assert.equal(terrakion.def, 20, "the DEF does not stack")

  block(400)
  runEffects(battle, terrakion, 2950)
  assert.equal(damageTaken(target), 100, "the 3 seconds start again")
  assert.equal(terrakion.def, 20)
  runEffects(battle, terrakion, 50)
  assert.equal(damageTaken(target), 100 + 200, "only the new blocked damage")
  assert.equal(terrakion.def, 5)
})
