import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Thunderclap Press hits the enemies on the way of its target, never the allies (82fb128b3)", () => {
  for (const team of [Team.RED_TEAM, Team.BLUE_TEAM]) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.GEODUDE, 3, 2, Team.RED_TEAM)
    const onTheWay = battle.spawn(Pkm.SNORLAX, 3, 4, team)
    const hp = onTheWay.hp

    AbilityStrategies[Ability.THUNDERCLAP_PRESS].process(
      caster,
      battle.board,
      target,
      false
    )

    const enemy = team === Team.RED_TEAM
    assert.equal(target.status.paralysis, true)
    assert.equal(onTheWay.status.paralysis, enemy, `team ${team}`)
    assert.equal(onTheWay.hp < hp, enemy, `team ${team}`)
  }
})
