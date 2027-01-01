import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Overheat hits the enemies within 4 cells of its caster, not of its target (36b48c7b5)", () => {
  const battle = createTestBattle()
  const moltres = battle.spawn(Pkm.MOLTRES, 0, 0, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 4, 0, Team.RED_TEAM)
  const nearCaster = battle.spawn(Pkm.SNORLAX, 0, 4, Team.RED_TEAM)
  const nearTarget = battle.spawn(Pkm.SNORLAX, 6, 0, Team.RED_TEAM)

  AbilityStrategies[Ability.OVERHEAT].process(
    moltres,
    battle.board,
    target,
    false
  )

  assert.ok(target.hp < target.maxHP)
  assert.ok(nearCaster.hp < nearCaster.maxHP, "4 cells away from Moltres")
  assert.equal(nearTarget.hp, nearTarget.maxHP, "6 cells away from Moltres")
})
