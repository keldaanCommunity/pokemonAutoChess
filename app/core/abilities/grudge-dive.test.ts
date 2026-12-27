import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("the recoil of Grudge Dive is never boosted by a crit or AP (82fb128b3)", () => {
  const recoils = [
    { crit: false, ap: 0 },
    { crit: true, ap: 100 }
  ].map(({ crit, ap }) => {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.SNORLAX, 3, 2, Team.BLUE_TEAM, { ap })
    const target = battle.spawn(Pkm.GEODUDE, 3, 3, Team.RED_TEAM)

    AbilityStrategies[Ability.GRUDGE_DIVE].process(
      caster,
      battle.board,
      target,
      crit
    )

    return caster.maxHP - caster.hp
  })

  assert.ok(recoils[0] > 0)
  assert.equal(recoils[1], recoils[0])
})
