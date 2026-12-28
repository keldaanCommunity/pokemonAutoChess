import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import type { PokemonEntity } from "../pokemon-entity"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/** Cobalion in (3, 1), with 3 allies and an enemy that true damage does not KO. */
function setUp(ap = 0) {
  const battle = createTestBattle()
  const cobalion = battle.spawn(Pkm.COBALION, 3, 1, Team.BLUE_TEAM, { ap })
  cobalion.atk = 20
  cobalion.def = 10
  cobalion.speDef = 10
  const allies = [0, 1, 2].map((x) =>
    battle.spawn(Pkm.SNORLAX, x, 0, Team.BLUE_TEAM)
  )
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  target.maxHP = 1000
  target.hp = 1000
  target.def = 50
  target.speDef = 50
  // the fight goes on after the KO of the target
  const otherEnemy = battle.spawn(Pkm.SNORLAX, 7, 5, Team.RED_TEAM)

  const knockOutAllies = (count: number) =>
    allies.splice(0, count).forEach((ally) => battle.knockOut(ally))
  const cast = (crit = false) => {
    cobalion.pp = cobalion.maxPP
    AbilityStrategies[Ability.SACRED_SWORD_IRON].process(
      cobalion,
      battle.board,
      target,
      crit
    )
  }
  return { battle, cobalion, target, otherEnemy, knockOutAllies, cast }
}

const damageTaken = (unit: PokemonEntity) => 1000 - unit.hp

test("Cobalion gains 2 ATK and 2 DEF per fallen ally, then deals 300% of its ATK as true damage", () => {
  for (const { fallen, ap, atk, def, damage } of [
    { fallen: 0, ap: 0, atk: 20, def: 10, damage: 60 },
    { fallen: 1, ap: 0, atk: 22, def: 12, damage: 66 },
    { fallen: 3, ap: 0, atk: 26, def: 16, damage: 78 },
    // AP scales the damage, but not the ATK and DEF gained
    { fallen: 3, ap: 100, atk: 26, def: 16, damage: 156 }
  ]) {
    const { cobalion, target, otherEnemy, knockOutAllies, cast } = setUp(ap)
    const otherEnemyHP = otherEnemy.hp
    knockOutAllies(fallen)

    cast()

    const message = `${fallen} fallen allies, ${ap} AP`
    assert.equal(cobalion.atk, atk, message)
    assert.equal(cobalion.def, def, message)
    assert.equal(cobalion.speDef, 10, message)
    assert.equal(damageTaken(target), damage, message)
    assert.equal(otherEnemy.hp, otherEnemyHP, message)
  }
})

test("a critical hit increases the damage, but not the ATK and DEF gained", () => {
  const { cobalion, target, knockOutAllies, cast } = setUp()
  cobalion.critPower = 2
  knockOutAllies(1)

  cast(true)

  assert.equal(cobalion.atk, 22)
  assert.equal(cobalion.def, 12)
  assert.equal(damageTaken(target), 3 * 22 * 2)
})

test("the ATK and DEF gained add up with each cast", () => {
  const { cobalion, target, knockOutAllies, cast } = setUp()

  knockOutAllies(1)
  cast()
  knockOutAllies(1)
  cast()

  assert.equal(cobalion.atk, 20 + 2 + 4)
  assert.equal(cobalion.def, 10 + 2 + 4)
  assert.equal(damageTaken(target), 3 * 22 + 3 * 26)
})

test("Cobalion regains 5 PP per fallen ally only if it knocks out the target", () => {
  /** PP after a cast that leaves the target with or without HP. */
  const ppAfterCast = (fallen: number, ko: boolean) => {
    const { cobalion, target, knockOutAllies, cast } = setUp()
    knockOutAllies(fallen)
    if (ko) target.hp = 1
    cast()
    assert.equal(target.hp <= 0, ko)
    return cobalion.pp
  }

  for (const fallen of [0, 1, 3]) {
    assert.equal(
      ppAfterCast(fallen, true) - ppAfterCast(fallen, false),
      5 * fallen,
      `${fallen} fallen allies`
    )
  }
})

test("the ATK and DEF, the damage and the PP scale with the stars", () => {
  for (const { stars, buff, multiplier, pp } of [
    { stars: 1, buff: 1, multiplier: 1, pp: 1 },
    { stars: 2, buff: 1, multiplier: 2, pp: 3 },
    { stars: 3, buff: 2, multiplier: 3, pp: 5 },
    { stars: 4, buff: 4, multiplier: 6, pp: 10 },
    { stars: 5, buff: 4, multiplier: 6, pp: 10 }
  ]) {
    const { cobalion, target, knockOutAllies, cast } = setUp()
    cobalion.stars = stars
    knockOutAllies(2)

    cast()
    const message = `${stars} stars`
    assert.equal(cobalion.atk, 20 + 2 * buff, message)
    assert.equal(cobalion.def, 10 + 2 * buff, message)
    assert.equal(damageTaken(target), multiplier * (20 + 2 * buff), message)
    const ppWithoutKo = cobalion.pp

    target.hp = 1
    cast()
    assert.equal(cobalion.pp - ppWithoutKo, 2 * pp, message)
  }
})
