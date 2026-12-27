import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("only an Unown leaves its player's board after casting Hidden Power, not a unit that copied it (55642ad17)", () => {
  for (const name of [Pkm.UNOWN_A, Pkm.SMEARGLE]) {
    const battle = createTestBattle({ blue: [{ name, x: 3, y: 1 }] })
    const [caster] = battle.blueUnits()

    AbilityStrategies[Ability.HIDDEN_POWER_A].process(
      caster,
      battle.board,
      null,
      false
    )

    const isUnown = name === Pkm.UNOWN_A
    assert.equal(battle.blueUnits().includes(caster), false, "out of the fight")
    assert.equal(battle.bluePlayer.board.size, isUnown ? 0 : 1, name)
    assert.equal(battle.bluePlayer.unownReminiscences, isUnown ? 1 : 0, name)
  }
})
