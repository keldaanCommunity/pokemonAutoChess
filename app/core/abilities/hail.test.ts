import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Hail does not freeze a unit immune to board effects (6fb5190a3)", (t) => {
  for (const immune of [false, true]) {
    const battle = createTestBattle()
    // every hailstone falls on the first cell of the target's half: (0, 3)
    t.mock.method(Math, "random", () => 0)
    const caster = battle.spawn(Pkm.MAGIKARP, 1, 1, Team.BLUE_TEAM)
    const hit = battle.spawn(Pkm.GEODUDE, 0, 3, Team.RED_TEAM)
    if (immune) hit.effects.add(EffectEnum.IMMUNITY_BOARD_EFFECTS)
    t.mock.method(hit, "handleSpecialDamage", noDamage)

    AbilityStrategies[Ability.HAIL].process(caster, battle.board, hit, false)

    const label = immune ? "immune" : "not immune"
    assert.equal(hit.status.freeze, !immune, label)
    assert.equal(hit.effects.has(EffectEnum.HAIL), !immune, label)
    t.mock.restoreAll()
  }
})
