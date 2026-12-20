import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import {
  createTestGameState,
  createTestPickPhase,
  createTestPlayer
} from "../core/test-helpers"
import type { Pokemon } from "../models/colyseus-models/pokemon"
import { getPokemonData } from "../models/precomputed/precomputed-pokemon-data"
import type GameRoom from "../rooms/game-room"
import { Rarity } from "../types/enum/Game"
import { AtlasItems, Gifts, Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { GiftEffects } from "./gift-shop"

const SWEEP = 400 // more steps than any pool has entries

/**
 * Opens the gift once for each of SWEEP evenly spread random values: every
 * candidate of the gift is picked at least once. Returns what was given.
 */
function openForEveryRandom(
  t: TestContext,
  gift: Item,
  setup: (player: ReturnType<typeof createTestPlayer>) => void = () => {}
) {
  const given = new Set<string>()
  for (let step = 0; step < SWEEP; step++) {
    const state = createTestGameState()
    const player = createTestPlayer(state, "player")
    setup(player)
    const room = {
      state,
      givePokemons(pokemons: Pokemon[]) {
        pokemons.forEach((p) => given.add(p.name))
      }
    } as unknown as GameRoom
    const random = (step + 0.5) / SWEEP
    t.mock.method(Math, "random", () => random)
    const effects = [GiftEffects[gift as keyof typeof GiftEffects]].flat()
    effects.forEach((effect) => effect(player, null, room))
    player.items.forEach((item) => given.add(item))
    t.mock.restoreAll()
  }
  return [...given]
}

for (const [gift, rarity, stars] of [
  [Item.COMMON_GIFT, Rarity.COMMON, 3],
  [Item.UNCOMMON_GIFT, Rarity.UNCOMMON, 2],
  [Item.RARE_GIFT, Rarity.RARE, 2],
  [Item.EPIC_GIFT, Rarity.EPIC, 2],
  [Item.ULTRA_GIFT, Rarity.ULTRA, 1]
] as const) {
  test(`${gift} keeps its tier, even without an active synergy to match (304506ced)`, (t) => {
    const given = openForEveryRandom(t, gift)

    assert.ok(given.length > 1)
    for (const name of given) {
      const data = getPokemonData(name as Pkm)
      assert.equal(data.rarity, rarity, name)
      assert.equal(data.stars, stars, name)
    }
  })
}

test("a rarity gift can give a regional Pokémon of the player's region, matched by family (304506ced)", (t) => {
  // the player's regional list holds the first form of each family
  const given = openForEveryRandom(t, Item.UNCOMMON_GIFT, (player) => {
    player.regionalPokemons.push(Pkm.ALOLAN_SANDSHREW)
  })

  assert.ok(given.includes(Pkm.ALOLAN_SANDSLASH))
  const regionals = given.filter((name) => getPokemonData(name as Pkm).regional)
  assert.deepEqual(regionals, [Pkm.ALOLAN_SANDSLASH])
})

test("the Deluxe Box never gives Awakening Emera (4ff005c71)", (t) => {
  const given = openForEveryRandom(t, Item.DELUXE_BOX)

  assert.equal(given.includes(Item.AWAKENING_EMERA), false)
  assert.equal(given.length, AtlasItems.length - 1, "every other Atlas item")
})

test("a gift cannot be given to a Pokemon (e4fd099c7)", () => {
  const { player, units, drop } = createTestPickPhase([
    { name: Pkm.MAGIKARP, x: 0, y: 1 }
  ])
  const [magikarp] = units
  player.items.push(Item.CHARCOAL)
  drop(Item.CHARCOAL, magikarp)
  assert.ok(magikarp.items.has(Item.CHARCOAL), "an item can be given")

  for (const gift of Gifts) {
    player.items.push(gift)
    drop(gift, magikarp)

    assert.equal(magikarp.items.has(gift), false, gift)
    assert.ok(player.items.includes(gift), gift)
  }
})
