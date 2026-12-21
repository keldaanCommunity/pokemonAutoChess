import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { AttackType, Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import type { PokemonEntity } from "../pokemon-entity"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Helping Hand doubles all the damage of its 2 allies, attacks included, for 2 seconds only (82fb128b3)", (t: TestContext) => {
  t.mock.method(Math, "random", () => 0.99) // no crit
  for (const hitWith of ["attack", "ability"]) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 3, 0, Team.BLUE_TEAM)
    const allies = [
      battle.spawn(Pkm.MACHOP, 2, 0, Team.BLUE_TEAM),
      battle.spawn(Pkm.MACHOP, 4, 0, Team.BLUE_TEAM)
    ]
    const target = battle.spawn(Pkm.SNORLAX, 3, 1, Team.RED_TEAM)
    target.def = 0 // no damage reduction, for round numbers
    target.speDef = 0
    const hit = (ally: PokemonEntity) => {
      const hp = target.hp
      if (hitWith === "attack") ally.state.attack(ally, battle.board, target)
      else {
        target.handleSpecialDamage(
          20,
          battle.board,
          AttackType.SPECIAL,
          ally,
          false
        )
      }
      return hp - target.hp
    }
    const damage = hit(allies[0])

    AbilityStrategies[Ability.HELPING_HAND].process(
      caster,
      battle.board,
      null,
      false
    )

    assert.equal(hit(allies[0]), 2 * damage, `${hitWith}: doubled`)
    battle.advance(2100)
    assert.equal(hit(allies[1]), damage, `${hitWith}: 2 seconds later`)
  }
})
