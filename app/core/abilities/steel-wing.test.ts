import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Steel Wing scales its base damage with AP, not the damage from DEF (3dc03e13f)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  caster.ap = 100
  caster.def = 10
  const damage = t.mock.method(target, "handleSpecialDamage", noDamage).mock

  AbilityStrategies[Ability.STEEL_WING].process(
    caster,
    battle.board,
    target,
    false
  )

  const [value, , , , , apBoost = true] = damage.calls[0].arguments
  const dealt = Number(value) * (apBoost ? 1 + caster.ap / 100 : 1)
  assert.equal(dealt, 10 * 2 + 2 * 10)
})
