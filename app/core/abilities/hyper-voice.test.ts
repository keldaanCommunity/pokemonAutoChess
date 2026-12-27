import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Hyper Voice hits the row of its target when cast, even if the target moves to another row (a30991c0e)", (t) => {
  t.mock.method(Math, "random", () => 0.99) // no confusion
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  const nextRow = battle.spawn(Pkm.GEODUDE, 5, 4, Team.RED_TEAM)
  // e.g. a Flying unit that flies away when hit
  const targetDamage = t.mock.method(target, "handleSpecialDamage", () => {
    target.moveTo(3, 4, battle.board, false)
    return noDamage()
  }).mock
  const nextRowDamage = t.mock.method(
    nextRow,
    "handleSpecialDamage",
    noDamage
  ).mock

  AbilityStrategies[Ability.HYPER_VOICE].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.equal(targetDamage.callCount(), 1)
  assert.equal(nextRowDamage.callCount(), 0)
})
