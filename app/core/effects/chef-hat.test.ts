import assert from "node:assert/strict"
import { test } from "node:test"
import type { Client } from "colyseus"
import { BOARD_WIDTH, GOURMET_COOK_DEFAULT_DURATION } from "../../config"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import PokemonFactory from "../../models/pokemon-factory"
import {
  OnDragDropItemCommand,
  onPokemonChangePosition
} from "../../rooms/commands/game-commands"
import { HerbaMysticas, Item } from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pkm } from "../../types/enum/Pokemon"
import { schemaValues } from "../../utils/schemas"
import { createTestPlayer, createTestRoom } from "../test-helpers"
import { OnSpotlightChangeEffect, OnStageStartEffect } from "./effect"
import { equipItems, ItemEffects } from "./items"
import { PassiveEffects } from "./passives"

/**
 * Chef Hat exploits fixed since 7.0. Items are dropped through the real
 * OnDragDropItemCommand and units are benched through the real
 * onPokemonChangePosition, so the item effects run in the same order as in a
 * game: the Chef Hat effects run before the command checks whether the unit
 * can actually hold the hat.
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

  const client = { auth: { uid: player.id }, send() {} } as unknown as Client

  /** The player drags an item from their inventory onto a unit. */
  function drop(item: Item, pokemon: Pokemon) {
    const command = new OnDragDropItemCommand()
    command.room = room
    command.state = state
    command.execute({
      client,
      detail: {
        zone: "board-zone",
        index: pokemon.positionY * BOARD_WIDTH + pokemon.positionX,
        id: item
      }
    })
  }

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
