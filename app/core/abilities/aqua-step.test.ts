import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("the SPEED gained with Aqua Step is multiplied by the Crit Power only when the cast is a critical hit (fc5f90cf9)", () => {
  const speedGained = (crit: boolean) => {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.QUAQUAVAL, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
    caster.critPower = 2
    const { speed } = caster

    AbilityStrategies[Ability.AQUA_STEP].process(
      caster,
      battle.board,
      target,
      crit
    )
    battle.advance(400)

    return caster.speed - speed
  }

  assert.ok(speedGained(false) > 0)
  assert.equal(speedGained(true), 2 * speedGained(false))
})
