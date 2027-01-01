import assert from "node:assert/strict"
import { test } from "node:test"
import { GOURMET_COOK_DEFAULT_DURATION } from "../../config"
import { getPokemonData } from "../../models/precomputed/precomputed-pokemon-data"
import { EvolutionType } from "../../types/EvolutionRules"
import { GamePhaseState } from "../../types/enum/Game"
import { Item, TMPerAbility } from "../../types/enum/Item"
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

test("when copies holding different TMs evolve, the TMs not kept go back to the inventory (5ab0d8dbb)", () => {
  // a single Human on the board: no TM given by the Human synergy
  const { player, state, units, drop } = createTestPickPhase([
    { name: Pkm.ABRA, x: 0, y: 1 },
    { name: Pkm.ABRA, x: 0, y: 0 },
    { name: Pkm.ABRA, x: 1, y: 0 }
  ])
  player.items.push(Item.TM_RAGE, Item.TM_COUNTER)
  drop(Item.TM_RAGE, units[0])
  drop(Item.TM_COUNTER, units[1])

  const evolved = EvolutionManager.tryEvolve(units[0], player, {
    type: EvolutionType.COUNT,
    state,
    stageLevel: state.stageLevel
  })

  assert.equal(evolved?.name, Pkm.KADABRA)
  const kept = TMPerAbility.get(evolved.tm)
  assert.ok(kept)
  assert.deepEqual(
    [kept, ...player.items].sort(),
    [Item.TM_COUNTER, Item.TM_RAGE].sort()
  )
})

test("the permanent HP gained by the copies are added once to their evolution (f34c6fdcb)", () => {
  const { player, state, units } = createTestPickPhase(
    [0, 1, 2].map((x) => ({ name: Pkm.BULBASAUR, x, y: 1 }))
  )
  units[0].addMaxHP(20)
  units[1].addMaxHP(10)

  const evolved = EvolutionManager.tryEvolve(units[0], player, {
    type: EvolutionType.COUNT,
    state,
    stageLevel: state.stageLevel
  })!

  const { hp } = getPokemonData(Pkm.IVYSAUR)
  assert.deepEqual([evolved.maxHP, evolved.hp], [hp + 30, hp + 30])
})

test("a chef that evolves with its copies keeps track of the dishes it cooked (4e99f0e4c)", () => {
  const { player, state, units, drop, move, advance } = createTestPickPhase([
    { name: Pkm.LICKITUNG, x: 0, y: 1 },
    { name: Pkm.LICKITUNG, x: 5, y: 0 },
    { name: Pkm.LICKITUNG, x: 6, y: 0 },
    { name: Pkm.MUNCHLAX, x: 1, y: 1 }, // next to the chef, which feeds it
    { name: Pkm.APPLIN, x: 3, y: 1 } // 3 Gourmets: 1 Chef Hat, 1 dish
  ])
  const [chef, , , munchlax] = units
  drop(Item.CHEF_HAT, chef)
  advance(GOURMET_COOK_DEFAULT_DURATION + 500)
  assert.ok(munchlax.dishes.has(Item.RAGE_CANDY_BAR))

  const evolved = EvolutionManager.tryEvolve(chef, player, {
    type: EvolutionType.COUNT,
    state,
    stageLevel: state.stageLevel
  })
  assert.equal(evolved?.name, Pkm.LICKILICKY)
  assert.ok(evolved.items.has(Item.CHEF_HAT))
  assert.ok(munchlax.dishes.has(Item.RAGE_CANDY_BAR), "still to be eaten")

  move(evolved, 0, 0) // the bench takes its Chef Hat off
  assert.equal(evolved.items.has(Item.CHEF_HAT), false)
  assert.equal(munchlax.dishes.size, 0, "the dish is taken back")
})
