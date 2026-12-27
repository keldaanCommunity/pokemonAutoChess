import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Tickle reaches its target out of melee range, as with a Wide Lens (0cb34596c)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  const farther = battle.spawn(Pkm.GEODUDE, 6, 5, Team.RED_TEAM)
  const { atk, def } = target
  const fartherStats = [farther.atk, farther.def]

  AbilityStrategies[Ability.TICKLE].process(caster, battle.board, target, false)

  assert.deepEqual([target.atk, target.def], [atk - 3, def - 3])
  assert.deepEqual([farther.atk, farther.def], fartherStats, "1 enemy at 1★")
})
