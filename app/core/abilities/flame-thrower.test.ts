import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Flamethrower always hits its target, even outside of the flame line (8fe299baa)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 2, 2, Team.BLUE_TEAM)
  // a knight's move away: the flame goes diagonally and misses this cell
  const target = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM)
  const damage = t.mock.method(target, "handleSpecialDamage").mock

  AbilityStrategies[Ability.FLAMETHROWER].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.equal(damage.callCount(), 1)
  assert.equal(target.status.burn, true)
})
