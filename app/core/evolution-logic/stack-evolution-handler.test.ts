import assert from "node:assert/strict"
import { test } from "node:test"
import { EvolutionType } from "../../types/EvolutionRules"
import { Pkm } from "../../types/enum/Pokemon"
import { schemaValues } from "../../utils/schemas"
import { createTestPickPhase } from "../test-helpers"
import { EvolutionManager } from "./evolution-manager"

test("Cosmog gains a stack when an ally evolves, and evolves once with the last stack (3717d587e, a97d3190b)", () => {
  for (const [missingStacks, name, stacks] of [
    [2, Pkm.COSMOG, 9],
    [1, Pkm.COSMOEM, 0]
  ] as const) {
    const { player, state, units } = createTestPickPhase([
      { name: Pkm.COSMOG, x: 4, y: 1 },
      ...[0, 1, 2].map((x) => ({ name: Pkm.BULBASAUR, x, y: 1 }))
    ])
    const [cosmog, bulbasaur] = units
    cosmog.stacks = cosmog.stacksRequired - missingStacks

    EvolutionManager.tryEvolve(bulbasaur, player, {
      type: EvolutionType.COUNT,
      state,
      stageLevel: state.stageLevel
    })

    const team = schemaValues(player.board).map((p) => [p.name, p.stacks])
    assert.deepEqual(team.sort(), [
      [name, stacks],
      [Pkm.IVYSAUR, 0]
    ])
  }
})
