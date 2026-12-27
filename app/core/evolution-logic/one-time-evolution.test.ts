import assert from "node:assert/strict"
import { test } from "node:test"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { schemaValues } from "../../utils/schemas"
import { AtlasNodeEffects } from "../atlas"
import { type BoardPokemonSetup, createTestPickPhase } from "../test-helpers"

/**
 * One-time evolutions (Rare Candy, Awakening Atlas node) evolve a single
 * Pokémon, without the copies a normal evolution needs (d83ac2c76,
 * fdcc93fe4, 7864cb1d9).
 */

function setup(team: BoardPokemonSetup[]) {
  const { room, player, units, ...pickPhase } = createTestPickPhase(team)

  /** The player gets an item, then drags it onto a unit. */
  function drop(item: Item, pokemon: Pokemon) {
    player.items.push(item)
    pickPhase.drop(item, pokemon)
  }

  const names = () =>
    schemaValues(player.board)
      .map((p) => p.name)
      .sort()

  return { room, player, units, drop, names }
}

test("a Rare Candy evolves only the Pokémon it is given to, not its other copies (d83ac2c76)", () => {
  const { units, drop, names } = setup([
    { name: Pkm.CHARMANDER, x: 0, y: 1 },
    { name: Pkm.CHARMANDER, x: 1, y: 1 }
  ])

  drop(Item.RARE_CANDY, units[0])

  assert.deepEqual(names(), [Pkm.CHARMANDER, Pkm.CHARMELEON].sort())
})

test("a Rare Candy that completes a set of 3 chains into the next evolution, which keeps the candy (7864cb1d9, fdcc93fe4)", () => {
  const { player, units, drop, names } = setup([
    { name: Pkm.CHARMANDER, x: 0, y: 1 },
    { name: Pkm.CHARMELEON, x: 1, y: 1 },
    { name: Pkm.CHARMELEON, x: 2, y: 1 }
  ])

  drop(Item.RARE_CANDY, units[0])

  // the new Charmeleon and the 2 others merge into a Charizard
  assert.deepEqual(names(), [Pkm.CHARIZARD])
  const [charizard] = schemaValues(player.board)
  assert.ok(charizard.items.has(Item.RARE_CANDY), "the candy is held")
  assert.equal(player.items.includes(Item.RARE_CANDY), false)
})

test("Awakening evolves each eligible Pokémon on its own, not by consuming its copies (d83ac2c76)", () => {
  const { player, room, names } = setup([
    { name: Pkm.CHARMANDER, x: 0, y: 1 },
    { name: Pkm.CHARMANDER, x: 1, y: 1 }
  ])

  AtlasNodeEffects.awakening!(player, room)

  assert.deepEqual(names(), [Pkm.CHARMELEON, Pkm.CHARMELEON])
})
