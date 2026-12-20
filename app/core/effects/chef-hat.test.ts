import assert from "node:assert/strict"
import { test } from "node:test"
import { GOURMET_COOK_DEFAULT_DURATION } from "../../config"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import PokemonFactory from "../../models/pokemon-factory"
import { onPokemonChangePosition } from "../../rooms/commands/game-commands"
import { HerbaMysticas, Item } from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pkm } from "../../types/enum/Pokemon"
import { schemaValues } from "../../utils/schemas"
import { createTestPlayer, createTestRoom, dropItem } from "../test-helpers"
import { OnSpotlightChangeEffect, OnStageStartEffect } from "./effect"
import { equipItems, ItemEffects } from "./items"
import { PassiveEffects } from "./passives"

/**
 * Items are dropped through the real OnDragDropItemCommand and units are
 * benched through the real onPokemonChangePosition, so the item effects run in
 * the same order as in a game: the Chef Hat effects run before the command
 * checks whether the unit can actually hold the hat.
 */

// cooking runs on a 500ms interval and lasts the default duration at stage 0
const COOKING_DONE = GOURMET_COOK_DEFAULT_DURATION + 500

// 4 Gourmet units on board: Gourmet tier 2, so 1 Chef Hat and 2 dishes per cook
const GOURMET_TEAM = [
  { name: Pkm.MUNCHLAX, x: 1, y: 1 },
  { name: Pkm.LICKITUNG, x: 2, y: 1 },
  { name: Pkm.APPLIN, x: 3, y: 1 }
]

function setupKitchen(team: { name: Pkm; x: number; y: number }[]) {
  const { room, state, advance } = createTestRoom()
  const player = createTestPlayer(state, "player")
  const units = team.map(({ name, x, y }) => {
    const pokemon = PokemonFactory.createPokemonFromName(name, player)
    pokemon.positionX = x
    pokemon.positionY = y
    player.board.set(pokemon.id, pokemon)
    return pokemon
  })
  player.updateSynergies() // gives the Chef Hats of the Gourmet tier

  /** The player drags an item from their inventory onto a unit. */
  const drop = (item: Item, pokemon: Pokemon) =>
    dropItem(room, player, item, pokemon)

  /** The player moves a unit to the bench, which takes its Chef Hat off. */
  function bench(pokemon: Pokemon, x: number) {
    const [oldX, oldY] = [pokemon.positionX, pokemon.positionY]
    pokemon.positionX = x
    pokemon.positionY = 0
    onPokemonChangePosition({
      pokemon,
      newX: x,
      newY: 0,
      oldX,
      oldY,
      player,
      state,
      room
    })
    player.updateSynergies()
  }

  /** How many of these items the player owns: inventory, held or eaten. */
  function count(items: Item[]) {
    const owned = [
      ...player.items,
      ...schemaValues(player.board).flatMap((p) => [
        ...p.items.values(),
        ...p.dishes.values()
      ])
    ]
    return owned.filter((item) => items.includes(item)).length
  }

  return { room, player, units, advance, drop, bench, count }
}

const NANAB = [Item.NANAB_BERRY]

test("taking the Chef Hat off Tropius takes back the Nanab Berries it cooked, even when another unit holds them (8083c3fae)", () => {
  const kitchen = setupKitchen([
    { name: Pkm.TROPIUS, x: 0, y: 1 },
    ...GOURMET_TEAM,
    { name: Pkm.BULBASAUR, x: 4, y: 2 }
  ])
  const [tropius, , , , bulbasaur] = kitchen.units

  kitchen.drop(Item.CHEF_HAT, tropius)
  kitchen.advance(COOKING_DONE)
  assert.equal(kitchen.count(NANAB), 2, "Tropius cooks 2 Nanab Berries")

  // a Nanab Berry is an item, not a dish: another unit can hold it
  kitchen.drop(Item.NANAB_BERRY, bulbasaur)
  assert.ok(bulbasaur.items.has(Item.NANAB_BERRY))

  kitchen.bench(tropius, 0)
  assert.ok(kitchen.player.items.includes(Item.CHEF_HAT))
  assert.equal(kitchen.count(NANAB), 0, "every berry cooked is taken back")

  // putting the hat back gives back what was cooked, never more: with Tropius
  // on the bench, Gourmet drops to tier 1, so 1 dish
  kitchen.drop(Item.CHEF_HAT, tropius)
  assert.equal(kitchen.count(NANAB), 1)
})

test("taking the Chef Hat off takes back one held Nanab Berry per berry cooked, not every one (8083c3fae)", () => {
  const kitchen = setupKitchen([
    { name: Pkm.TROPIUS, x: 0, y: 1 },
    ...GOURMET_TEAM,
    { name: Pkm.BULBASAUR, x: 4, y: 2 }
  ])
  const [tropius, munchlax, , , bulbasaur] = kitchen.units

  // a Nanab Berry the player got another way, held by Munchlax
  kitchen.player.items.push(Item.NANAB_BERRY)
  kitchen.drop(Item.NANAB_BERRY, munchlax)

  kitchen.drop(Item.CHEF_HAT, tropius)
  kitchen.advance(COOKING_DONE)
  kitchen.drop(Item.NANAB_BERRY, bulbasaur)
  assert.equal(kitchen.count(NANAB), 3)

  kitchen.bench(tropius, 0)
  assert.equal(
    kitchen.count(NANAB),
    1,
    "only the 2 berries cooked by Tropius are taken back"
  )
})

test("losing a Gourmet tier takes back the Nanab Berries the chef cooked, not the other ones", () => {
  // 5 Gourmet units: Gourmet tier 3, so 2 Chef Hats
  const kitchen = setupKitchen([
    ...GOURMET_TEAM,
    { name: Pkm.SLURPUFF, x: 4, y: 1 },
    { name: Pkm.TROPIUS, x: 0, y: 1 } // the last hat holder loses its hat
  ])
  const [munchlax, , , slurpuff, tropius] = kitchen.units
  // a Nanab Berry the player got another way
  kitchen.player.items.push(Item.NANAB_BERRY)

  kitchen.drop(Item.CHEF_HAT, munchlax)
  kitchen.drop(Item.CHEF_HAT, tropius)
  kitchen.advance(COOKING_DONE)
  assert.equal(kitchen.count(NANAB), 3, "Tropius cooks 2 Nanab Berries")

  kitchen.bench(slurpuff, 0) // Gourmet tier 2: 1 Chef Hat

  assert.ok(!tropius.items.has(Item.CHEF_HAT), "Tropius lost its hat")
  assert.ok(munchlax.items.has(Item.CHEF_HAT))
  assert.equal(
    kitchen.count(NANAB),
    1,
    "only the berries cooked are taken back"
  )
})

test("a chef losing its hat takes its dishes back from the units it fed, not from those another chef fed", () => {
  // Lickilicky and Lickitung both cook Rage Candy Bars. 5 Gourmet families:
  // Gourmet tier 3, so 2 Chef Hats and 2 dishes per chef
  const kitchen = setupKitchen([
    { name: Pkm.LICKILICKY, x: 2, y: 2 },
    { name: Pkm.MUNCHLAX, x: 7, y: 3 },
    { name: Pkm.APPLIN, x: 6, y: 3 },
    { name: Pkm.TROPIUS, x: 7, y: 1 },
    { name: Pkm.SLURPUFF, x: 5, y: 3 },
    // their neighbours
    { name: Pkm.BULBASAUR, x: 1, y: 2 },
    { name: Pkm.SQUIRTLE, x: 2, y: 1 },
    { name: Pkm.CHARMANDER, x: 3, y: 2 },
    { name: Pkm.PIKACHU, x: 4, y: 1 },
    { name: Pkm.LICKITUNG, x: 3, y: 1 } // the last hat holder loses its hat
  ])
  const { player, units } = kitchen
  const [lickilicky, , , , slurpuff] = units
  const lickitung = units.at(-1)!
  kitchen.drop(Item.CHEF_HAT, lickilicky)
  kitchen.drop(Item.CHEF_HAT, lickitung)
  kitchen.advance(COOKING_DONE)

  const fedBy = (chef: Pokemon) =>
    chef.cook!.fedPokemonsId.map((id) => player.board.get(id)!)
  const eats = (pokemon: Pokemon) => pokemon.dishes.has(Item.RAGE_CANDY_BAR)
  const fedByLickitung = fedBy(lickitung)
  const fedByLickilicky = fedBy(lickilicky)
  assert.deepEqual(fedByLickitung.map(eats), [true, true])
  assert.deepEqual(fedByLickilicky.map(eats), [true, true])

  kitchen.bench(slurpuff, 7) // Gourmet tier 2: 1 Chef Hat

  assert.ok(!lickitung.items.has(Item.CHEF_HAT), "Lickitung lost its hat")
  assert.deepEqual(fedByLickitung.map(eats), [false, false])
  assert.deepEqual(
    fedByLickilicky.map(eats),
    [true, true],
    "Lickilicky still has its hat"
  )
})

test("a chef losing its hat takes its dish back from a unit it fed that evolved since", () => {
  // 3 Gourmet units: Gourmet tier 1, 1 dish
  const kitchen = setupKitchen([
    { name: Pkm.MUNCHLAX, x: 0, y: 3 },
    { name: Pkm.APPLIN, x: 7, y: 3 },
    { name: Pkm.LICKITUNG, x: 4, y: 1 },
    { name: Pkm.BULBASAUR, x: 4, y: 2 } // its only neighbour
  ])
  const [, , lickitung, bulbasaur] = kitchen.units
  kitchen.drop(Item.CHEF_HAT, lickitung)
  kitchen.advance(COOKING_DONE)
  assert.ok(bulbasaur.dishes.has(Item.RAGE_CANDY_BAR))

  // an evolution gives the dishes to a new unit, with a new id
  const ivysaur = kitchen.player.transformPokemon(bulbasaur, Pkm.IVYSAUR)
  assert.ok(ivysaur.dishes.has(Item.RAGE_CANDY_BAR))

  kitchen.bench(lickitung, 0)

  assert.ok(!lickitung.items.has(Item.CHEF_HAT))
  assert.ok(!ivysaur.dishes.has(Item.RAGE_CANDY_BAR))
})

test("a Chef Hat taken off in the 2 seconds after the stage starts does not cook (d09a40cfe)", () => {
  const kitchen = setupKitchen([
    { name: Pkm.TROPIUS, x: 0, y: 1 },
    ...GOURMET_TEAM
  ])
  const [tropius] = kitchen.units
  const { player, room } = kitchen

  // the hat was put on during an earlier stage, its cooking is over
  equipItems(tropius, [Item.CHEF_HAT], player)
  player.items.splice(player.items.indexOf(Item.CHEF_HAT), 1)

  // next stage starts: held item effects, as in updatePlayerBetweenStages
  ItemEffects[Item.CHEF_HAT]
    ?.filter((effect) => effect instanceof OnStageStartEffect)
    .forEach((effect) => effect.apply({ pokemon: tropius, player, room }))

  kitchen.advance(1000)
  kitchen.bench(tropius, 0)
  kitchen.advance(2000 + COOKING_DONE)

  assert.equal(tropius.cook, undefined, "Tropius never started cooking")
  assert.equal(kitchen.count(NANAB), 0)
})

test("a second Chef Hat dropped on a chef is refused and does not cook again (947f1ea7c)", () => {
  // 5 Gourmet units: Gourmet tier 3, so 2 Chef Hats
  const kitchen = setupKitchen([
    { name: Pkm.TROPIUS, x: 0, y: 1 },
    ...GOURMET_TEAM,
    { name: Pkm.SLURPUFF, x: 4, y: 1 }
  ])
  const [tropius] = kitchen.units
  const hats = () =>
    kitchen.player.items.filter((item) => item === Item.CHEF_HAT).length
  assert.equal(hats(), 2)

  kitchen.drop(Item.CHEF_HAT, tropius)
  kitchen.advance(COOKING_DONE)
  assert.equal(kitchen.count(NANAB), 2)

  kitchen.drop(Item.CHEF_HAT, tropius)
  kitchen.advance(COOKING_DONE)
  assert.equal(hats(), 1, "the second hat stays in the inventory")
  assert.equal(kitchen.count(NANAB), 2, "no dish is given twice")
})

test("a Chef Hat dropped on a unit with 3 items is refused and does not cook (c3ee07cd9)", () => {
  const kitchen = setupKitchen([
    { name: Pkm.TROPIUS, x: 0, y: 1 },
    ...GOURMET_TEAM
  ])
  const [tropius] = kitchen.units
  equipItems(
    tropius,
    [Item.LEFTOVERS, Item.ROCKY_HELMET, Item.SHELL_BELL],
    kitchen.player
  )

  kitchen.drop(Item.CHEF_HAT, tropius)
  kitchen.advance(COOKING_DONE)

  assert.ok(kitchen.player.items.includes(Item.CHEF_HAT))
  assert.equal(tropius.cook, undefined)
  assert.equal(kitchen.count(NANAB), 0)
})

test("a Chef Hat dropped on a unit that cannot hold items is refused and does not cook (c3ee07cd9)", () => {
  const kitchen = setupKitchen([
    { name: Pkm.TROPIUS, x: 0, y: 1 },
    ...GOURMET_TEAM
  ])
  const [tropius] = kitchen.units
  tropius.canHoldItems = false // no Gourmet unit has this today: forced to cover the check

  kitchen.drop(Item.CHEF_HAT, tropius)
  kitchen.advance(COOKING_DONE)

  assert.ok(kitchen.player.items.includes(Item.CHEF_HAT))
  assert.equal(tropius.cook, undefined)
  assert.equal(kitchen.count(NANAB), 0)
})

test("a chef that transforms keeps track of its dishes: Cherrim entering the spotlight (0386ba7ab)", () => {
  const kitchen = setupKitchen([
    { name: Pkm.CHERRIM, x: 0, y: 1 },
    ...GOURMET_TEAM,
    { name: Pkm.BULBASAUR, x: 0, y: 2 }
  ])
  const [cherrim] = kitchen.units

  kitchen.drop(Item.CHEF_HAT, cherrim)
  kitchen.advance(COOKING_DONE)
  assert.ok(kitchen.count(HerbaMysticas) > 0, "Cherrim fed its neighbours")

  PassiveEffects[Passive.BLOSSOM]
    ?.filter((effect) => effect instanceof OnSpotlightChangeEffect)
    .forEach((effect) =>
      effect.apply({
        pokemon: cherrim,
        player: kitchen.player,
        inSpotlight: true
      })
    )
  const sunlight = schemaValues(kitchen.player.board).find(
    (p) => p.name === Pkm.CHERRIM_SUNLIGHT
  )
  assert.ok(sunlight, "Cherrim transformed")
  assert.ok(sunlight.items.has(Item.CHEF_HAT))

  kitchen.bench(sunlight, 0)
  assert.equal(
    kitchen.count(HerbaMysticas),
    0,
    "taking the hat off still takes back the dishes cooked before the transformation"
  )
})

test("a dish given back by a chef goes to another unit when the one it fed cannot eat it anymore (a89389ea4)", () => {
  // 3 Gourmet units: Gourmet tier 1, 1 dish
  const kitchen = setupKitchen([
    { name: Pkm.MUNCHLAX, x: 0, y: 3 },
    { name: Pkm.APPLIN, x: 7, y: 3 },
    { name: Pkm.LICKITUNG, x: 4, y: 1 },
    { name: Pkm.BULBASAUR, x: 4, y: 2 } // its only neighbour
  ])
  const { player, room } = kitchen
  const [, , lickitung, bulbasaur] = kitchen.units
  kitchen.drop(Item.CHEF_HAT, lickitung)
  kitchen.advance(COOKING_DONE)
  assert.ok(bulbasaur.dishes.has(Item.RAGE_CANDY_BAR))

  kitchen.bench(lickitung, 0) // the dish is taken back
  bulbasaur.dishes.add(Item.ROCK_SALT) // another dish: it cannot eat more
  lickitung.positionX = 4
  lickitung.positionY = 1
  onPokemonChangePosition({
    pokemon: lickitung,
    newX: 4,
    newY: 1,
    oldX: 0,
    oldY: 0,
    player,
    state: room.state,
    room
  })
  player.updateSynergies()
  kitchen.drop(Item.CHEF_HAT, lickitung) // the dish is given back

  assert.equal(bulbasaur.dishes.has(Item.RAGE_CANDY_BAR), false)
  assert.equal(kitchen.count([Item.RAGE_CANDY_BAR]), 1, "not lost")
})
