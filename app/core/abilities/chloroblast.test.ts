import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("the recoil of Chloroblast is half the max HP of its caster, never boosted by a crit or AP (82fb128b3)", () => {
  const recoils = [
    { crit: false, ap: 0 },
    { crit: true, ap: 100 }
  ].map(({ crit, ap }) => {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.SNORLAX, 3, 2, Team.BLUE_TEAM, { ap })
    const target = battle.spawn(Pkm.GEODUDE, 3, 3, Team.RED_TEAM)

    AbilityStrategies[Ability.CHLOROBLAST].process(
      caster,
      battle.board,
      target,
      crit
    )

    return { lost: caster.maxHP - caster.hp, half: caster.maxHP / 2 }
  })

  for (const { lost, half } of recoils) assert.ok(Math.abs(lost - half) <= 1)
})
