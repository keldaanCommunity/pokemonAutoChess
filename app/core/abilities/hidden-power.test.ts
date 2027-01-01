import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Item, Mushrooms, Sweets } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { schemaValues } from "../../utils/schemas"
import { createTestBattle, seededRandom } from "../test-helpers"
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

test("Hidden Power O gives actual dishes, never the generic Berries, Mushrooms, Sweets or Herba Mystica (8672bad79)", (t) => {
  t.mock.method(Math, "random", seededRandom(1))
  const given = new Set<Item>()
  for (let cast = 0; cast < 40; cast++) {
    const battle = createTestBattle({
      blue: [
        { name: Pkm.UNOWN_O, x: 0, y: 1 },
        ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((x) =>
          [0, 2, 3].map((y) => ({ name: Pkm.MAGIKARP, x, y }))
        )
      ]
    })
    const unown = battle.blueUnits().find((p) => p.name === Pkm.UNOWN_O)!
    AbilityStrategies[Ability.HIDDEN_POWER_O].process(
      unown,
      battle.board,
      null,
      false
    )
    schemaValues(battle.bluePlayer.board).forEach((p) =>
      p.dishes.forEach((dish) => given.add(dish))
    )
  }

  const generic = [
    Item.BERRIES,
    Item.MUSHROOMS,
    Item.SWEETS,
    Item.HERBA_MYSTICA
  ]
  assert.deepEqual(
    generic.filter((dish) => given.has(dish)),
    []
  )
  // the generic Mushrooms and Sweets were rolled, and made into actual ones
  assert.ok(Mushrooms.some((mushroom) => given.has(mushroom)))
  assert.ok(Sweets.some((sweet) => given.has(sweet)))
})
