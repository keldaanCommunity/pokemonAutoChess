import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Stone Edge takes back what it gave, even if the caster's AP changed (f079cd6a2)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 1, 1, Team.BLUE_TEAM)
  const critChance = caster.critChance
  AbilityStrategies[Ability.STONE_EDGE].process(
    caster,
    battle.board,
    null,
    false
  )
  assert.equal(caster.critChance, critChance + 20)

  caster.ap += 100
  battle.advance(10_050) // 5 s at 1 star

  assert.equal(caster.critChance, critChance)
})
