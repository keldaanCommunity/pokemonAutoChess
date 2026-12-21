import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Acid Armor counts only the attacks received at melee: other damage does not use it up (82fb128b3)", () => {
  for (const otherHits of [0, 4]) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.SNORLAX, 3, 2, Team.BLUE_TEAM)
    const attacker = battle.spawn(Pkm.GEODUDE, 3, 3, Team.RED_TEAM)
    AbilityStrategies[Ability.ACID_ARMOR].process(
      caster,
      battle.board,
      attacker,
      false
    )
    // damage that is not an attack at melee: burn, poison, abilities...
    for (let i = 0; i < otherHits; i++) battle.damage(caster, 1)
    const def = attacker.def

    attacker.state.attack(attacker, battle.board, caster)

    assert.equal(attacker.def, def - 1, `after ${otherHits} other hits`)
  }
})
