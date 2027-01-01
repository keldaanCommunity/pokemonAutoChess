import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Uproar stops periodic damage and sleep immunity if the caster is KO, silenced or resurrecting", (t) => {
  for (const during of ["KO", "silence", "resurrection"] as const) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.WIGGLYTUFF, 3, 1, Team.BLUE_TEAM)
    const ally = battle.spawn(Pkm.SNORLAX, 3, 2, Team.BLUE_TEAM)
    const enemy = battle.spawn(Pkm.MAGIKARP, 3, 4, Team.RED_TEAM)
    const hits = t.mock.method(enemy, "handleSpecialDamage").mock

    AbilityStrategies[Ability.UPROAR].process(
      caster,
      battle.board,
      null,
      false
    )
    assert.equal(ally.effects.has(EffectEnum.IMMUNITY_SLEEP), true)

    if (during === "KO") {
      battle.knockOut(caster)
    } else if (during === "silence") {
      caster.status.triggerSilence(3000, caster)
    } else {
      caster.status.addResurrection(caster)
      battle.knockOut(caster)
    }

    battle.advance(3100)

    assert.equal(hits.callCount(), 0)
    assert.equal(ally.effects.has(EffectEnum.IMMUNITY_SLEEP), false)
  }
})
