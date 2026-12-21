import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Anchor Shot hits the farthest enemy even when no cell is free around the caster (82fb128b3)", () => {
  for (const surrounded of [false, true]) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
    if (surrounded) {
      for (const [x, y] of [
        [1, 0],
        [0, 1],
        [1, 1]
      ]) {
        battle.spawn(Pkm.MAGIKARP, x, y, Team.BLUE_TEAM)
      }
    }
    const farthest = battle.spawn(Pkm.SNORLAX, 7, 5, Team.RED_TEAM)
    const hp = farthest.hp + farthest.shield

    AbilityStrategies[Ability.ANCHOR_SHOT].process(
      caster,
      battle.board,
      null,
      false
    )

    assert.ok(farthest.hp + farthest.shield < hp, `surrounded: ${surrounded}`)
  }
})
