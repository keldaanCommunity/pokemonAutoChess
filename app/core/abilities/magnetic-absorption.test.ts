import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Magnetic Absorption damages an adjacent target that it does not need to pull (76ba7c339)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 2, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  const damage = t.mock.method(target, "handleSpecialDamage").mock

  AbilityStrategies[Ability.MAGNETIC_ABSORPTION].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.deepEqual([target.positionX, target.positionY], [3, 3], "not moved")
  assert.equal(damage.callCount(), 1)
  assert.equal(damage.calls[0].arguments[0], 30, "1 star damage")
})
