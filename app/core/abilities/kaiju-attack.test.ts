import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Kaiju Attack throws its rock at the enemy with the highest max HP of the fight, not of its species (e4d1e3f76)", () => {
  for (const magikarpBuffed of [false, true]) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
    const snorlax = battle.spawn(Pkm.SNORLAX, 1, 4, Team.RED_TEAM)
    const magikarp = battle.spawn(Pkm.MAGIKARP, 6, 4, Team.RED_TEAM) // far away
    assert.ok(snorlax.baseHP > magikarp.baseHP)
    if (magikarpBuffed) {
      magikarp.addMaxHP(snorlax.maxHP, magikarp, 0, false)
    }

    AbilityStrategies[Ability.KAIJU_ATTACK].process(
      caster,
      battle.board,
      snorlax,
      false
    )
    battle.advance(2000)

    const hit = [snorlax, magikarp].map((enemy) => enemy.hp < enemy.maxHP)
    assert.deepEqual(hit, [!magikarpBuffed, magikarpBuffed])
  }
})
