import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Unbound turns Hoopa into Hoopa Unbound, one star higher (60f315e08)", () => {
  const battle = createTestBattle()
  const hoopa = battle.spawn(Pkm.HOOPA, 3, 1, Team.BLUE_TEAM)
  const stars = hoopa.stars

  AbilityStrategies[Ability.UNBOUND].process(hoopa, battle.board, null, false)

  assert.equal(hoopa.name, Pkm.HOOPA_UNBOUND)
  assert.equal(hoopa.stars, stars + 1)
  assert.equal(hoopa.skill, Ability.HYPERSPACE_FURY)
})
