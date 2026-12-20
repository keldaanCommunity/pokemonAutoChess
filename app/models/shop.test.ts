import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { assertNoProblems } from "../test-report"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { SpecialGameRule } from "../types/enum/SpecialGameRule"
import PokemonFactory from "./pokemon-factory"
import Shop, { getBuyPrice, getSellPrice } from "./shop"

const sellPrice = (
  name: Pkm,
  { items = [], shiny = false }: { items?: Item[]; shiny?: boolean } = {},
  rule: SpecialGameRule | null = null
) => {
  const pokemon = PokemonFactory.createPokemonFromName(name, { shiny })
  items.forEach((item) => pokemon.items.add(item))
  return getSellPrice(pokemon, rule)
}

describe("getSellPrice", () => {
  test("a tier 1 pokemon sells for its rarity cost", () => {
    assert.equal(sellPrice(Pkm.PIDGEY), 1) // common
    assert.equal(sellPrice(Pkm.BULBASAUR), 3) // rare
  })

  test("evolved pokemons sell for 3^(stars-1) * cost * 0.75, rounded up", () => {
    assert.equal(sellPrice(Pkm.PIDGEOTTO), 3) // ceil(1 * 3 * 0.75)
    assert.equal(sellPrice(Pkm.IVYSAUR), 7) // ceil(3 * 3 * 0.75)
    assert.equal(sellPrice(Pkm.VENUSAUR), 21) // ceil(3 * 9 * 0.75)
  })

  test("a rare candy does not raise the sell price", () => {
    assert.equal(sellPrice(Pkm.IVYSAUR, { items: [Item.RARE_CANDY] }), 3)
    assert.equal(sellPrice(Pkm.GYARADOS, { items: [Item.RARE_CANDY] }), 0)
    assert.equal(sellPrice(Pkm.GYARADOS), 10)
  })

  test("uniques, legendaries and duos have fixed prices", () => {
    assert.equal(sellPrice(Pkm.LAPRAS), 10)
    assert.equal(sellPrice(Pkm.MEWTWO), 10)
    assert.equal(sellPrice(Pkm.LATIOS), 5) // unique duo, half price each
  })

  test("special pokemons have their own price", () => {
    assert.equal(sellPrice(Pkm.EGG), 2)
    assert.equal(sellPrice(Pkm.EGG, { shiny: true }), 10)
    assert.equal(sellPrice(Pkm.DITTO), 5)
    assert.equal(sellPrice(Pkm.EEVEE), 1)
    assert.equal(sellPrice(Pkm.VAPOREON), 1) // any Eevee evolution
    assert.equal(sellPrice(Pkm.MAGIKARP), 0)
  })

  test("Free Market makes everything free to sell, except eggs", () => {
    const rule = SpecialGameRule.FREE_MARKET
    assert.equal(sellPrice(Pkm.VENUSAUR, {}, rule), 0)
    assert.equal(sellPrice(Pkm.EGG, {}, rule), 2)
  })

  test("every pokemon has a finite, non-negative integer sell price", () => {
    const invalid = Object.values(Pkm)
      .filter((name) => name !== Pkm.DEFAULT)
      .map((name) => [name, sellPrice(name)] as const)
      .filter(([, price]) => !Number.isInteger(price) || price < 0)
      .map(([name, price]) => `${name}: sells for ${price}`)
    assertNoProblems(invalid, {
      what: "pokemons whose sell price is not a whole number of gold, 0 or more",
      fix: "check the sell price rules in getSellPrice, in app/models/shop.ts."
    })
  })
})

describe("getBuyPrice", () => {
  test("a regular pokemon costs its rarity cost", () => {
    assert.equal(getBuyPrice(Pkm.PIDGEY), 1)
    assert.equal(getBuyPrice(Pkm.BULBASAUR), 3)
  })

  test("special pokemons have their own price", () => {
    assert.equal(getBuyPrice(Pkm.DITTO), 5)
    assert.equal(getBuyPrice(Pkm.MELTAN), 0)
  })

  test("Free Market makes everything free to buy", () => {
    assert.equal(getBuyPrice(Pkm.BULBASAUR, SpecialGameRule.FREE_MARKET), 0)
  })

  test("selling a pokemon just bought from the shop refunds it fully", () => {
    const shop = new Shop()
    const shopPokemons = new Set([
      ...shop.commonPool,
      ...shop.uncommonPool,
      ...shop.rarePool,
      ...shop.epicPool,
      ...shop.ultraPool
    ])
    assert.ok(shopPokemons.size > 0)
    const mismatches = [...shopPokemons]
      .map((name) => [name, getBuyPrice(name), sellPrice(name)] as const)
      .filter(([, buy, sell]) => buy !== sell)
      .map(([name, buy, sell]) => `${name}: costs ${buy}, sells for ${sell}`)
    assertNoProblems(mismatches, {
      what: "shop pokemons that do not sell for the price they cost",
      why: "A player who sells a pokemon just bought, by mistake for example, must get all the gold back.",
      fix: "make getBuyPrice and getSellPrice, in app/models/shop.ts, give the same price."
    })
  })
})
