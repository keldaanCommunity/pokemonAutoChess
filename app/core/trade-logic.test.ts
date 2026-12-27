import assert from "node:assert/strict"
import { test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { canBeTraded, computeTradeCooldown } from "./trade-logic"

const create = (name: Pkm, items: Item[] = [], shiny = false) => {
  const pokemon = PokemonFactory.createPokemonFromName(name, { shiny })
  items.forEach((item) => pokemon.items.add(item))
  return pokemon
}

test("only real pokemons can be traded", () => {
  assert.equal(canBeTraded(null), false)
  assert.equal(canBeTraded(create(Pkm.EGG)), false)
  assert.equal(canBeTraded(create(Pkm.PIDGEY)), true)
})

test("two common tier 1 pokemons without items have the base cooldown", () => {
  // (base 4 + rarity 1 + 1 + stars 0 + 0) / 2
  assert.equal(computeTradeCooldown(create(Pkm.PIDGEY), create(Pkm.RATTATA)), 3)
})

test("rarity and stars increase the cooldown", () => {
  // (4 + rare 2 + common 1 + 3 stars 3 + 0) / 2 = 5
  assert.equal(
    computeTradeCooldown(create(Pkm.VENUSAUR), create(Pkm.PIDGEY)),
    5
  )
})

test("components cost 1, crafted items 2 and atlas items 6", () => {
  const base = computeTradeCooldown(create(Pkm.PIDGEY), create(Pkm.RATTATA))
  const withComponents = computeTradeCooldown(
    create(Pkm.PIDGEY, [Item.MIRACLE_SEED, Item.TWISTED_SPOON]),
    create(Pkm.RATTATA)
  )
  const withCrafted = computeTradeCooldown(
    create(Pkm.PIDGEY, [Item.SHELL_BELL, Item.LEFTOVERS]),
    create(Pkm.RATTATA)
  )
  assert.equal(withComponents, base + 1) // (6 + 2) / 2
  assert.equal(withCrafted, base + 2) // (6 + 4) / 2
})

test("a shiny egg adds 3 turns", () => {
  const egg = computeTradeCooldown(create(Pkm.EGG), create(Pkm.PIDGEY))
  const shinyEgg = computeTradeCooldown(
    create(Pkm.EGG, [], true),
    create(Pkm.PIDGEY)
  )
  assert.equal(shinyEgg, egg + 3)
})
