import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Lunar Blessing cures the negative status of the allies at full HP too (82fb128b3)", () => {
  for (const fullHP of [false, true]) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 3, 0, Team.BLUE_TEAM)
    const ally = battle.spawn(Pkm.SNORLAX, 4, 0, Team.BLUE_TEAM)
    ally.status.triggerPoison(5000, ally, undefined)
    if (!fullHP) ally.hp -= 50
    assert.ok(ally.status.poisonStacks > 0)

    AbilityStrategies[Ability.LUNAR_BLESSING].process(
      caster,
      battle.board,
      null,
      false
    )
    ally.status.updateAllStatus(50, ally, battle.board) // a cured status ends

    assert.equal(ally.status.poisonStacks, 0, `full HP: ${fullHP}`)
  }
})
