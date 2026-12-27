import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Forecast (Castform Rain) gives PP to its allies, not to the caster (e1fc5e77c)", () => {
  const battle = createTestBattle()
  const castform = battle.spawn(Pkm.CASTFORM_RAIN, 3, 1, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.MAGIKARP, 4, 1, Team.BLUE_TEAM)
  castform.pp = castform.maxPP
  const allyPP = ally.pp

  AbilityStrategies[Ability.FORECAST].process(
    castform,
    battle.board,
    null,
    false
  )

  assert.equal(castform.pp, 0)
  assert.equal(ally.pp, allyPP + 8, "3 star PP")
})
