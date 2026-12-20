import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Dishes, Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { isIn } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Hidden Power O never gives the generic BERRIES dish (8672bad79)", (t) => {
  // BERRIES is the last dish: a random value close to 1 picked it
  for (const random of [0, 0.25, 0.5, 0.75, 0.999]) {
    t.mock.method(Math, "random", () => random)
    const battle = createTestBattle({
      blue: [
        { name: Pkm.MAGIKARP, x: 0, y: 1 },
        { name: Pkm.GEODUDE, x: 1, y: 1 },
        { name: Pkm.ODDISH, x: 2, y: 1 }
      ]
    })
    const caster = schemaValues(battle.simulation.blueTeam)[0]

    AbilityStrategies[Ability.HIDDEN_POWER_O].process(
      caster,
      battle.board,
      null,
      false
    )

    battle.bluePlayer.board.forEach((pokemon) => {
      const [dish] = schemaValues(pokemon.dishes)
      assert.ok(dish, `${pokemon.name} got a dish (random ${random})`)
      assert.notEqual(dish, Item.BERRIES, `random ${random}`)
      assert.ok(
        isIn(Dishes, dish) && dish !== Item.HERBA_MYSTICA,
        `${dish} is a specific dish (random ${random})`
      )
    })
    t.mock.restoreAll()
  }
})
