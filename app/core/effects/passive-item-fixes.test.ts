import assert from "node:assert/strict"
import { test } from "node:test"
import { GOURMET_COOK_DEFAULT_DURATION } from "../../config"
import Player from "../../models/colyseus-models/player"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import { computeSynergies } from "../../models/colyseus-models/synergies"
import PokemonFactory from "../../models/pokemon-factory"
import { onPokemonChangePosition } from "../../rooms/commands/game-commands"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { removeFromArray } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import {
  createTestBattle,
  createTestPlayer,
  createTestRoom,
  dropItem
} from "../test-helpers"

/** Passive and item bugs fixed since 7.0. */

/** A player with these units on their board, in a pick phase room. */
function setupBoard(team: { name: Pkm; x: number; y: number }[]) {
  const { room, state, advance } = createTestRoom()
  const player = createTestPlayer(state, "player")
  const units = team.map(({ name, x, y }) => {
    const pokemon = PokemonFactory.createPokemonFromName(name, player)
    pokemon.positionX = x
    pokemon.positionY = y
    player.board.set(pokemon.id, pokemon)
    return pokemon
  })
  player.updateSynergies()

  const drop = (item: Item, pokemon: Pokemon) =>
    dropItem(room, player, item, pokemon)

  /** The player moves a unit, then the synergies are updated. */
  function move(pokemon: Pokemon, x: number, y: number) {
    const [oldX, oldY] = [pokemon.positionX, pokemon.positionY]
    pokemon.positionX = x
    pokemon.positionY = y
    onPokemonChangePosition({
      pokemon,
      newX: x,
      newY: y,
      oldX,
      oldY,
      player,
      state,
      room
    })
    player.updateSynergies()
  }

  return { room, state, player, units, advance, drop, move }
}

for (const [name, nbTypes] of [
  [Pkm.KECLEON, 2],
  [Pkm.ARCEUS, 3]
] as const) {
  test(`${name} copies the top synergies, except Stellar (4590f64b8)`, () => {
    const pokemon = PokemonFactory.createPokemonFromName(name)
    pokemon.positionY = 1
    const bonus = new Map([
      [Synergy.STELLAR, 6],
      [Synergy.FIRE, 4],
      [Synergy.WATER, 3],
      [Synergy.GRASS, 2]
    ])

    computeSynergies([pokemon], bonus)

    assert.equal(pokemon.types.has(Synergy.STELLAR), false)
    assert.deepEqual(
      schemaValues(pokemon.types),
      [Synergy.FIRE, Synergy.WATER, Synergy.GRASS].slice(0, nbTypes)
    )
  })
}

test("a Porygon given Light by a Shiny Stone is not in the spotlight (2a528dfe7)", () => {
  const battle = createTestBattle({
    blue: [
      { name: Pkm.PORYGON, x: 0, y: 1, items: [Item.SHINY_STONE] },
      { name: Pkm.ROGGENROLA, x: 3, y: 2 }
    ],
    red: [{ name: Pkm.GEODUDE, x: 0, y: 1 }],
    beforeFight: (blue) => {
      blue.lightX = 3
      blue.lightY = 2
    }
  })
  battle.simulation.start()
  const [porygon, roggenrola] = schemaValues(battle.simulation.blueTeam)

  assert.ok(battle.bluePlayer.effects.has(EffectEnum.SHINING_RAY))
  assert.equal(roggenrola.status.light, true, "the unit in the spotlight")
  assert.equal(porygon.inSpotlight, false)
  assert.equal(porygon.status.light, false)
  assert.equal(porygon.effects.has(EffectEnum.SHINING_RAY), false)
})

test("a Porygon that copies Light counts as in the spotlight and gets the Light effect (2a528dfe7)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.PORYGON, x: 0, y: 1 }],
    // Light is the opponent's top synergy: Porygon copies it
    red: [
      { name: Pkm.ROGGENROLA, x: 0, y: 1 },
      { name: Pkm.FINNEON, x: 1, y: 1 },
      { name: Pkm.PATRAT, x: 2, y: 1 }
    ],
    beforeFight: (blue) => {
      blue.lightX = 7
      blue.lightY = 3
    }
  })
  battle.simulation.start()
  const [porygon] = schemaValues(battle.simulation.blueTeam)

  assert.ok(porygon.types.has(Synergy.LIGHT))
  assert.equal(porygon.inSpotlight, true)
  assert.equal(porygon.status.light, true)
  assert.ok(porygon.effects.has(EffectEnum.LIGHT_PULSE))
})

test("a Finizen that does not come from the board (Gold Mask) does not add a Palafin to the board (8b6cb38b8)", () => {
  const battle = createTestBattle()
  // what Gold Mask does: a new unit, only in the fight
  const finizen = battle.spawn(Pkm.FINIZEN, 3, 2, Team.BLUE_TEAM)
  battle.simulation.start() // alone in its team: turns into a hero at once

  assert.equal(finizen.name, Pkm.PALAFIN_HERO)
  assert.equal(battle.bluePlayer.board.size, 0)
})

test("a Finizen from the board still turns the board unit into Palafin (8b6cb38b8)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.FINIZEN, x: 3, y: 2 }]
  })
  battle.simulation.start()

  assert.deepEqual(
    schemaValues(battle.bluePlayer.board).map((p) => p.name),
    [Pkm.PALAFIN]
  )
})

const COOKING_DONE = GOURMET_COOK_DEFAULT_DURATION + 500

// with the chef, 4 Gourmet units: tier 2, 1 Chef Hat and 2 dishes per cook
const KITCHEN = [
  { name: Pkm.MUNCHLAX, x: 1, y: 1 },
  { name: Pkm.LICKITUNG, x: 2, y: 1 },
  { name: Pkm.SLURPUFF, x: 4, y: 1 },
  { name: Pkm.TRUBBISH, x: 5, y: 2 }
]

test("Trubbish eats an apple like a dish: one at a time, without giving Trash (8153a2cab)", () => {
  const { player, units, advance, drop } = setupBoard([
    { name: Pkm.APPLIN, x: 3, y: 1 },
    ...KITCHEN
  ])
  const [applin, , , , trubbish] = units
  const maxHP = trubbish.maxHP

  drop(Item.CHEF_HAT, applin)
  advance(COOKING_DONE)
  const [apple] = player.items
  assert.deepEqual([...player.items], [apple, apple], "Applin cooks 2 apples")

  drop(apple, trubbish)
  drop(apple, trubbish)

  assert.equal(trubbish.maxHP, maxHP + 15)
  assert.deepEqual(schemaValues(trubbish.dishes), [apple])
  assert.deepEqual([...player.items], [apple], "the second apple is refused")
})

for (const [chef, dishes] of [
  [Pkm.APPLIN, "apples"],
  [Pkm.TROPIUS, "Nanab Berries"]
] as const) {
  test(`Trubbish cannot gain max HP endlessly from the ${dishes} a chef gives back (8153a2cab)`, () => {
    const { player, units, advance, drop, move } = setupBoard([
      { name: chef, x: 3, y: 1 },
      ...KITCHEN
    ])
    const [cook, , , , trubbish] = units
    const maxHP = trubbish.maxHP
    drop(Item.CHEF_HAT, cook)
    advance(COOKING_DONE)

    const maxHPAfterEachCycle: number[] = []
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const dish of player.items.filter((i) => i !== Item.CHEF_HAT)) {
        drop(dish, trubbish)
      }
      maxHPAfterEachCycle.push(trubbish.maxHP)
      move(cook, 3, 0) // to the bench: the hat comes off
      move(cook, 3, 1)
      drop(Item.CHEF_HAT, cook) // the dishes not recycled are given back
      advance(COOKING_DONE) // and the chef does not cook again
    }

    const [first, ...next] = maxHPAfterEachCycle
    assert.ok(first > maxHP, "Trubbish recycles what was cooked")
    assert.deepEqual(
      next,
      next.map(() => first)
    )
  })
}

test("a Nanab Berry recycled by Trubbish still counts when the Gourmet tier drops (8153a2cab)", () => {
  const { player, units, advance, drop, move } = setupBoard([
    { name: Pkm.TROPIUS, x: 3, y: 1 },
    ...KITCHEN
  ])
  const [tropius, munchlax, , , trubbish] = units
  const nanabs = () => player.items.filter((i) => i === Item.NANAB_BERRY)
  drop(Item.CHEF_HAT, tropius)
  advance(COOKING_DONE)
  assert.equal(nanabs().length, 2, "Gourmet tier 2: 2 Nanab Berries")

  drop(Item.NANAB_BERRY, trubbish)
  move(munchlax, 1, 0) // Gourmet tier 1: only 1 dish allowed, already recycled
  assert.equal(nanabs().length, 0)

  move(munchlax, 1, 1) // Gourmet tier 2 again: the second dish comes back
  assert.equal(nanabs().length, 1)

  // back to tier 1, the hat taken off and put back: nothing more to give
  move(munchlax, 1, 0)
  move(tropius, 3, 0)
  move(tropius, 3, 1)
  drop(Item.CHEF_HAT, tropius)
  advance(COOKING_DONE)
  assert.equal(nanabs().length, 0)
})

for (const [item, name, form] of [
  [Item.METEORITE, Pkm.DEOXYS, Pkm.DEOXYS_ATTACK],
  [Item.ROTOM_CATALOG, Pkm.ROTOM, Pkm.ROTOM_HEAT]
] as const) {
  test(`${item}: only one form change at a time (fa125f9d2)`, () => {
    const { player, units, drop } = setupBoard([
      { name, x: 0, y: 1 },
      { name, x: 1, y: 1 }
    ])
    player.items.push(item, item)

    drop(item, units[0])
    drop(item, units[1])

    assert.equal(player.choices.length, 1)
    assert.equal(player.choices[0].type, "form_change")
  })

  test(`${item}: no form change for a unit that left the board (fa125f9d2)`, () => {
    const { player, units, drop } = setupBoard([{ name, x: 0, y: 1 }])
    player.items.push(item)
    drop(item, units[0])
    const [choice] = player.choices

    player.board.delete(units[0].id) // sold before the choice is made
    choice.onChoice?.(1)

    assert.equal(player.board.size, 0)
    assert.equal(
      schemaValues(player.board).some((p) => p.name === form),
      false
    )
  })
}

test("Recycle Ticket gives back a Helix Fossil, not the generic Fossil Stone (1c983dbc0)", () => {
  const { player, units, drop } = setupBoard([
    { name: Pkm.GEODUDE, x: 0, y: 1 }
  ])
  const [geodude] = units
  player.items.push(Item.OLD_AMBER, Item.WATER_STONE)
  drop(Item.OLD_AMBER, geodude) // crafted from 2 Fossil Stones
  drop(Item.WATER_STONE, geodude) // Fossil Stone + Mystic Water
  assert.deepEqual(schemaValues(geodude.items).sort(), [
    Item.OLD_AMBER,
    Item.WATER_STONE
  ])

  player.items.push(Item.RECYCLE_TICKET)
  drop(Item.RECYCLE_TICKET, geodude)

  assert.equal(geodude.items.size, 0)
  assert.deepEqual([...player.items].sort(), [
    Item.HELIX_FOSSIL,
    Item.HELIX_FOSSIL,
    Item.HELIX_FOSSIL,
    Item.MYSTIC_WATER
  ])
})

test("a unit made 3 stars by a Star Piece counts for the pink Mission Order (f1200bd6d)", (t) => {
  const completed = t.mock.method(
    Player.prototype,
    "completeMissionOrder",
    // like the real one, without its delayed reward
    function (this: Player, missionOrder: Item) {
      removeFromArray(this.items, missionOrder)
    }
  ).mock
  const { player, units, drop } = setupBoard([
    { name: Pkm.CHARIZARD, x: 0, y: 1 },
    { name: Pkm.BLASTOISE, x: 1, y: 1 },
    { name: Pkm.VENUSAUR, x: 2, y: 1 },
    { name: Pkm.PIDGEOTTO, x: 3, y: 1 }
  ])
  player.items.push(Item.MISSION_ORDER_PINK, Item.STAR_PIECE)
  player.updateSynergies()
  assert.equal(completed.callCount(), 0, "3 units with 3 stars")

  drop(Item.STAR_PIECE, units[3])

  assert.deepEqual(
    completed.calls.map((call) => call.arguments[0]),
    [Item.MISSION_ORDER_PINK]
  )
})
