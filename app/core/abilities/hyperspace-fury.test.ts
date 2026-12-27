import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"
import { castAbility } from "./cast"

test("Hyperspace Fury only crits when the caster's abilities can crit (3e89dda97)", (t) => {
  const hits = (abilityCrit: boolean) => {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.HOOPA_UNBOUND, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
    caster.critChance = 100
    caster.critPower = 2
    if (abilityCrit) caster.effects.add(EffectEnum.ABILITY_CRIT)
    const damage = t.mock.method(target, "handleSpecialDamage", noDamage).mock

    castAbility(
      AbilityStrategies[Ability.HYPERSPACE_FURY],
      caster,
      battle.board,
      target
    )

    return damage.callCount()
  }

  assert.ok(hits(false) > 0)
  assert.equal(hits(true), 2 * hits(false))
})
