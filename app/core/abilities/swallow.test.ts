import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Swallow does not reset the cast count read by Aqua Egg and Spirit Wand (4c506eea4)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)

  // 3 stockpiles, then a spit up
  for (let cast = 0; cast < 4; cast++) {
    AbilityStrategies[Ability.SWALLOW].process(
      caster,
      battle.board,
      target,
      false
    )
  }

  assert.equal(caster.count.ult, 4)
})
