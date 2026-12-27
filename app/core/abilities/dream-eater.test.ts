import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Dream Eater puts to sleep an enemy that can sleep, not its target that cannot (89b167ee2)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  const other = battle.spawn(Pkm.GEODUDE, 5, 4, Team.RED_TEAM)
  target.effects.add(EffectEnum.IMMUNITY_SLEEP)

  AbilityStrategies[Ability.DREAM_EATER].process(
    caster,
    battle.board,
    target,
    false
  )

  assert.equal(other.status.sleep, true)
  assert.equal(target.status.sleep, false)
})
