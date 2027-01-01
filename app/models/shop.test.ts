import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { RarityProbabilityPerLevel, SellPrices } from "../config"
import type { PokemonEntity } from "../core/pokemon-entity"
import {
  addToBoard,
  createTestGameState,
  createTestPlayer,
  createTestRoom,
  dropItem
} from "../core/test-helpers"
import { assertNoProblems } from "../test-report"
import { Rarity } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { SpecialGameRule } from "../types/enum/SpecialGameRule"
import { Synergy } from "../types/enum/Synergy"
import PokemonFactory from "./pokemon-factory"
import { getPokemonData } from "./precomputed/precomputed-pokemon-data"
import Shop, { getBuyPrice, getPoolSize, getSellPrice } from "./shop"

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

  test("units made from a single copy sell like the unit they come from (b8d93d9ce, b9cfb69eb)", () => {
    // a weather form, a Burmy that evolved alone, and Pikachus changed by an item
    assert.equal(sellPrice(Pkm.CHERRIM_SUNLIGHT), sellPrice(Pkm.CHERRIM))
    assert.equal(sellPrice(Pkm.MOTHIM), sellPrice(Pkm.BURMY_PLANT))
    assert.equal(sellPrice(Pkm.PIKACHU_LIBRE), sellPrice(Pkm.PIKACHU))
    assert.equal(sellPrice(Pkm.PIKACHU_SURFER), sellPrice(Pkm.PIKACHU))
    // Primeape evolves into Annihilape with stacks, not with copies
    assert.equal(sellPrice(Pkm.ANNIHILAPE), SellPrices.ANNIHILAPE)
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

describe("additional pokemons", () => {
  test("Cherubi joins the pool with as many copies as a 2-stage line: Cherrim Sunlight is a form, not a 3rd stage (a54e2bef2)", () => {
    const state = createTestGameState()
    const copies = () =>
      state.shop.epicPool.filter((name) => name === Pkm.CHERUBI).length
    assert.equal(getPokemonData(Pkm.CHERUBI).stages, 3)
    assert.equal(copies(), 0)

    state.shop.addAdditionalPokemon(Pkm.CHERUBI, state)

    assert.equal(copies(), getPoolSize(Rarity.EPIC, 2))
  })
})

describe("Magnet Pull", () => {
  test("when no Steel unit is left, Magnet Pull gives a Meltan and puts back the unit it drew (25b9c3f50)", (t) => {
    for (const steelLeft of [true, false]) {
      const state = createTestGameState()
      const player = createTestPlayer(state, "player")
      if (!steelLeft) {
        state.shop.commonPool = state.shop.commonPool.filter(
          (name) => !getPokemonData(name).types.includes(Synergy.STEEL)
        )
      }
      const poolSize = state.shop.commonPool.length
      t.mock.method(Math, "random", () => 0) // a common unit
      const meltan = { ap: 0, luck: 0 } as PokemonEntity

      const pulled = state.shop.magnetPull(meltan, player, state)

      t.mock.restoreAll()
      // Meltan is a Steel unit too, but does not come from the pool
      assert.equal(pulled === Pkm.MELTAN, !steelLeft, pulled)
      assert.ok(getPokemonData(pulled).types.includes(Synergy.STEEL), pulled)
      assert.equal(
        state.shop.commonPool.length,
        steelLeft ? poolSize - 1 : poolSize
      )
    }
  })
})

describe("Soothe Bell", () => {
  /** The shop after giving a Soothe Bell to the only unit of the board. */
  function sootheBellShop(name: Pkm, level = 2) {
    const { room, state } = createTestRoom()
    const player = createTestPlayer(state, "player")
    player.experienceManager.level = level
    const pokemon = addToBoard(player, { name, x: 3, y: 1 })
    player.items.push(Item.SOOTHE_BELL)
    dropItem(room, player, Item.SOOTHE_BELL, pokemon)
    assert.ok(!player.items.includes(Item.SOOTHE_BELL))
    return [...player.shop]
  }

  test("fills the shop when no unit of the board is about to evolve (c5afc5fd8)", (t) => {
    t.mock.method(Math, "random", () => 0) // every slot looks for such a unit
    const wantedTypes = getPokemonData(Pkm.PIDGEOT).types
    const shop = sootheBellShop(Pkm.PIDGEOT)
    assert.equal(shop.length, 6)
    for (const name of shop) {
      const { types } = getPokemonData(name)
      assert.ok(
        types.some((type) => wantedTypes.includes(type)),
        name
      )
    }
  })

  test("offers the units of the board that are about to evolve", (t) => {
    t.mock.method(Math, "random", () => 0)
    assert.deepEqual(sootheBellShop(Pkm.SPEAROW), Array(6).fill(Pkm.SPEAROW))
  })

  test("the best roll gives the highest rarity of every level (c5afc5fd8)", (t) => {
    t.mock.method(Math, "random", () => 0.99)
    const rarities = [
      Rarity.COMMON,
      Rarity.UNCOMMON,
      Rarity.RARE,
      Rarity.EPIC,
      Rarity.ULTRA
    ]
    for (const [level, odds] of Object.entries(RarityProbabilityPerLevel)) {
      const highest = rarities[odds.findLastIndex((odd) => odd > 0)]
      for (const name of sootheBellShop(Pkm.PIDGEOT, Number(level))) {
        const { rarity } = getPokemonData(name)
        assert.equal(rarity, highest, `${name} at level ${level}`)
      }
    }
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
