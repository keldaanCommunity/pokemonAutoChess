import assert from "node:assert/strict"
import { test } from "node:test"
import { EvolutionType } from "../../types/EvolutionRules"
import { GamePhaseState } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { schemaValues } from "../../utils/schemas"
import { createTestPickPhase } from "../test-helpers"
import { EvolutionManager } from "./evolution-manager"

test("a unit disguised by Illusion does not count as a copy of the unit it looks like (b1a7b2ea1)", () => {
  const { player, state, units } = createTestPickPhase([
    { name: Pkm.BULBASAUR, x: 0, y: 1 },
    { name: Pkm.BULBASAUR, x: 1, y: 1 },
    { name: Pkm.ZORUA, x: 2, y: 1 }
  ])
  units[2].index = units[0].index // Illusion: it looks like a Bulbasaur

  const evolved = EvolutionManager.tryEvolve(units[0], player, {
    type: EvolutionType.COUNT,
    state,
    stageLevel: state.stageLevel
  })

  assert.equal(evolved, null)
  assert.deepEqual(
    schemaValues(player.board)
      .map((p) => p.name)
      .sort(),
    [Pkm.BULBASAUR, Pkm.BULBASAUR, Pkm.ZORUA]
  )
})

test("the evolution of 3 copies gets the dishes of the copies, but not during a fight (78ee8c35a)", () => {
  for (const [phase, dishes] of [
    [GamePhaseState.PICK, [Item.RAGE_CANDY_BAR]],
    [GamePhaseState.FIGHT, []]
  ] as const) {
    const { player, state, units } = createTestPickPhase([
      { name: Pkm.BULBASAUR, x: 0, y: 1 },
      { name: Pkm.BULBASAUR, x: 1, y: 1 },
      { name: Pkm.BULBASAUR, x: 2, y: 0 }
    ])
    units[2].dishes.add(Item.RAGE_CANDY_BAR)
    state.phase = phase

    const evolved = EvolutionManager.tryEvolve(units[0], player, {
      type: EvolutionType.COUNT,
      state,
      stageLevel: state.stageLevel
    })

    assert.equal(evolved?.name, Pkm.IVYSAUR)
    assert.deepEqual(schemaValues(evolved.dishes), dishes, `phase ${phase}`)
  }
})
