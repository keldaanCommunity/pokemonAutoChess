import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { ConsumableItems, Dishes, Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { DEFAULT_RED_TEAM, playFight, seededRandom } from "../test-helpers"

/**
 * Smoke tests: every holdable item is equipped, and every dish is eaten, by a
 * pokemon that then fights a full battle. They check that nothing throws,
 * that the fight ends and that no unit ends with broken stats.
 */

const consumables = new Set<Item>(ConsumableItems)
const holdableItems = Object.values(Item).filter(
  (item) => !consumables.has(item)
)

describe("every item can be held in a fight", () => {
  for (const item of holdableItems) {
    test(item, (t) => {
      t.mock.method(Math, "random", seededRandom(7))
      const battle = playFight(
        {
          blue: [
            { name: Pkm.MACHOP, x: 3, y: 1, items: [item] },
            { name: Pkm.ABRA, x: 4, y: 2 }
          ],
          red: DEFAULT_RED_TEAM
        },
        item
      )
      assert.ok(battle.simulation.finished, "the fight should end within 30s")
    })
  }
})

describe("every dish can be eaten before a fight", () => {
  for (const dish of Dishes) {
    test(dish, (t) => {
      t.mock.method(Math, "random", seededRandom(7))
      const battle = playFight(
        {
          blue: [
            { name: Pkm.MACHOP, x: 3, y: 1, dishes: [dish] },
            { name: Pkm.ABRA, x: 4, y: 2 }
          ],
          red: DEFAULT_RED_TEAM
        },
        dish
      )
      const machop = [...battle.bluePlayer.board.values()].find(
        (p) => p.name === Pkm.MACHOP
      )
      assert.equal(machop?.dishes.size, 0, "the dish should be consumed")
    })
  }
})
