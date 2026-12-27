import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("the enemies caught by Soul Trap choose its caster as their target (82fb128b3)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 2, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.MAGIKARP, 0, 2, Team.BLUE_TEAM)
  const enemy = battle.spawn(Pkm.GEODUDE, 3, 4, Team.RED_TEAM) // 2 cells away
  enemy.setTarget(ally)

  AbilityStrategies[Ability.SOUL_TRAP].process(
    caster,
    battle.board,
    enemy,
    false
  )

  assert.equal(enemy.targetEntityId, caster.id)
})
