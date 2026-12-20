import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Venoshock deals double damage to a poisoned target, whatever the poison of the caster (c60e5901b)", (t) => {
  for (const [poisoned, damage] of [
    ["caster", 30],
    ["target", 60]
  ] as const) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
    const unit = poisoned === "caster" ? caster : target
    unit.status.poisonStacks = 1
    const damageDealt = t.mock.method(
      target,
      "handleSpecialDamage",
      noDamage
    ).mock

    AbilityStrategies[Ability.VENOSHOCK].process(
      caster,
      battle.board,
      target,
      false
    )

    assert.equal(damageDealt.calls[0].arguments[0], damage, `${poisoned}`)
  }
})
