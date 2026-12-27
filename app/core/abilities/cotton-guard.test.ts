import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Cotton Guard does not put to sleep a unit immune to board effects (6fb5190a3)", (t) => {
  for (const immune of [false, true]) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    const inFront = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
    if (immune) inFront.effects.add(EffectEnum.IMMUNITY_BOARD_EFFECTS)
    t.mock.method(inFront, "handleSpecialDamage", noDamage)

    AbilityStrategies[Ability.COTTON_GUARD].process(
      caster,
      battle.board,
      inFront,
      false
    )

    assert.equal(
      inFront.status.sleep,
      !immune,
      immune ? "immune" : "not immune"
    )
  }
})
