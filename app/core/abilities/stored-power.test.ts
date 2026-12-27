import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Stored Power compares the caster's speed with the caster's base speed (fd3302b86)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  // a target with another base speed than the Magikarp
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  caster.speed *= 2 // +100% speed
  const damage = t.mock.method(target, "handleSpecialDamage", noDamage).mock

  AbilityStrategies[Ability.STORED_POWER].process(
    caster,
    battle.board,
    target,
    false
  )
  battle.advance(1100)

  assert.equal(damage.calls[0].arguments[0], 20, "10 at 1 star, x2")
})
