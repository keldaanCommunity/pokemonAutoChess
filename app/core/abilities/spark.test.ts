import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Spark bounces at most 4 times (82fb128b3)", (t: TestContext) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
  // a row of enemies, each one next to the following one
  const enemies = [7, 6, 5, 4, 3, 2, 1, 0].map((x) =>
    battle.spawn(Pkm.SNORLAX, x, 4, Team.RED_TEAM)
  )
  const hits = enemies.map((enemy) =>
    t.mock.method(enemy, "handleSpecialDamage")
  )

  AbilityStrategies[Ability.SPARK].process(
    caster,
    battle.board,
    enemies[0], // at the end of the row
    false
  )
  battle.advance(5000)

  const total = hits.reduce((sum, hit) => sum + hit.mock.callCount(), 0)
  assert.equal(total, 1 + 4) // the first hit, then 4 bounces
})

test("Spark never bounces back to the enemy it hit first", (t: TestContext) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM)
  const next = battle.spawn(Pkm.SNORLAX, 4, 4, Team.RED_TEAM)
  const hits = [target, next].map((enemy) =>
    t.mock.method(enemy, "handleSpecialDamage")
  )

  AbilityStrategies[Ability.SPARK].process(caster, battle.board, target, false)
  battle.advance(5000)

  assert.deepEqual(
    hits.map((hit) => hit.mock.callCount()),
    [1, 1]
  )
})
