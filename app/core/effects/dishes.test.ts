import assert from "node:assert/strict"
import { test } from "node:test"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { createTestBattle } from "../test-helpers"

test("the Rainbow Bean of a ghost gives no reward to the player of the ghost (8519714a0)", () => {
  for (const isGhostBattle of [false, true]) {
    const battle = createTestBattle({
      red: [{ name: Pkm.MAGIKARP, x: 3, y: 1, dishes: [Item.RAINBOW_BEAN] }],
      beforeFight: (_bluePlayer, redPlayer) => {
        // Gourmet gives a sweet, Baby a golden egg chance and Flora mulch
        for (const synergy of [Synergy.GOURMET, Synergy.BABY, Synergy.FLORA]) {
          redPlayer.synergies.set(synergy, 9)
        }
      }
    })
    const { redPlayer } = battle
    battle.simulation.isGhostBattle = isGhostBattle
    const rewards = () => [
      redPlayer.items.length,
      redPlayer.goldenEggChance,
      redPlayer.mulch
    ]
    const before = rewards()

    battle.simulation.start()

    if (isGhostBattle) {
      assert.deepEqual(rewards(), before, "a ghost")
    } else {
      assert.ok(
        rewards().every((reward, i) => reward > before[i]),
        "the player themselves"
      )
    }
  }
})
