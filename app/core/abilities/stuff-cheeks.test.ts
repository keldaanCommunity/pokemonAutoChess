import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Stuff Cheeks turns the berry heal into a shield scaled once by AP (1a84c5d1f)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM, {
    items: [Item.GANLON_BERRY]
  })
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  caster.ap = 100

  AbilityStrategies[Ability.STUFF_CHEEKS].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.equal(caster.shield, 50 * 2, "Ganlon Berry: 50 HP, +100% AP")
})
