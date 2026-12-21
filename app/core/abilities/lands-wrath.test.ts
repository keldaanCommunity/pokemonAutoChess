import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("AP boosts all the damage of Land's Wrath, the ATK part only once (82fb128b3)", () => {
  const damageWith = (ap: number) => {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MACHOP, 3, 2, Team.BLUE_TEAM, { ap })
    const target = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
    target.speDef = 0 // no damage reduction, for round numbers
    const hp = target.hp

    AbilityStrategies[Ability.LANDS_WRATH].process(
      caster,
      battle.board,
      target,
      false
    )

    return hp - target.hp
  }

  assert.equal(damageWith(100), 2 * damageWith(0))
})
