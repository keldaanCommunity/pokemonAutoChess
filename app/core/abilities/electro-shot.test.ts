import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Electro Shot does not fire if its caster is KO, silenced or resurrecting when the charge ends (bd9144b1d)", () => {
  for (const during of ["nothing", "KO", "silence", "resurrection"]) {
    const battle = createTestBattle()
    const archaludon = battle.spawn(Pkm.ARCHALUDON, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.GEODUDE, 3, 4, Team.RED_TEAM)
    const hp = target.hp + target.shield

    AbilityStrategies[Ability.ELECTRO_SHOT].process(
      archaludon,
      battle.board,
      target,
      false
    )
    // while charging
    if (during === "KO") {
      battle.knockOut(archaludon)
    } else if (during === "silence") {
      archaludon.status.triggerSilence(3000, archaludon)
    } else if (during === "resurrection") {
      archaludon.status.addResurrection(archaludon)
      battle.knockOut(archaludon)
      assert.equal(archaludon.status.resurrecting, true)
    }
    battle.advance(2100)

    assert.equal(
      target.hp + target.shield < hp,
      during === "nothing",
      `target hit after ${during}`
    )
  }
})
