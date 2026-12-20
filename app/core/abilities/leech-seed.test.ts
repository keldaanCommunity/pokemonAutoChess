import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Leech Seed deals a percentage of the target's max HP (1501e217a)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  const damage = t.mock.method(target, "handleSpecialDamage", noDamage).mock

  AbilityStrategies[Ability.LEECH_SEED].process(
    caster,
    battle.board,
    target,
    false
  )
  battle.advance(3000)

  assert.ok(damage.callCount() > 0)
  assert.equal(damage.calls[0].arguments[0], (4 * target.maxHP) / 100)
})
