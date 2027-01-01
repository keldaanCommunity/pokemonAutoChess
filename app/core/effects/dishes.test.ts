import assert from "node:assert/strict"
import { test } from "node:test"
import { SetSchema } from "@colyseus/schema"
import { assertNoProblems } from "../../test-report"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { schemaValues } from "../../utils/schemas"
import { createTestBattle, statsOf } from "../test-helpers"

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

test("a Sandwich gives something for every type, Poison and Stellar included (2443ecd48)", () => {
  /** The stats with which a unit of a single type starts the fight. */
  const statsWith = (type: Synergy, dishes: Item[]) => {
    const battle = createTestBattle({
      blue: [{ name: Pkm.MAGIKARP, x: 3, y: 1, dishes }],
      beforeFight: ({ board }) =>
        schemaValues(board).forEach((pokemon) => {
          pokemon.types = new SetSchema<Synergy>([type])
        })
    })
    battle.simulation.start()
    const [unit] = battle.blueUnits()
    assert.deepEqual(schemaValues(unit.types), [type])
    return {
      ...statsOf(unit),
      shield: unit.shield,
      dodge: unit.dodge,
      luck: unit.luck,
      pp: unit.pp
    }
  }
  const types = Object.values(Synergy)
  assert.ok(types.length > 30)

  const nothing = types.filter((type) => {
    const [without, withSandwich] = [[], [Item.SANDWICH]].map((dishes) =>
      JSON.stringify(statsWith(type, dishes))
    )
    return without === withSandwich
  })

  assertNoProblems(nothing, {
    what: "types for which a Sandwich gives nothing",
    why: "Its description promises a bonus for each type of the unit (Poison and Stellar were missing, 2443ecd48).",
    fix: "add the type to the effect of Item.SANDWICH, in app/core/effects/dishes.ts."
  })
})
