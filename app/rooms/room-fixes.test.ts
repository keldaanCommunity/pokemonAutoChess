import assert from "node:assert/strict"
import { test } from "node:test"
import type { Client } from "colyseus"
import { BOARD_WIDTH } from "../config"
import { AtlasTree } from "../config/game/atlas"
import { OnStageStartEffect } from "../core/effects/effect"
import { PassiveEffects } from "../core/effects/passives"
import {
  createTestGameState,
  createTestPickPhase,
  createTestPlayer,
  createTestRoom
} from "../core/test-helpers"
import type Player from "../models/colyseus-models/player"
import type { Pokemon } from "../models/colyseus-models/pokemon"
import PokemonFactory from "../models/pokemon-factory"
import { GamePhaseState } from "../types/enum/Game"
import { Item, SynergyGems, SynergyGivenByGem } from "../types/enum/Item"
import { Passive } from "../types/enum/Passive"
import { Pkm } from "../types/enum/Pokemon"
import { TownEncounters } from "../types/enum/TownEncounter"
import { isIn } from "../utils/array"
import { schemaValues } from "../utils/schemas"
import {
  OnDragDropCombineCommand,
  OnUpdatePhaseCommand
} from "./commands/game-commands"
import GameRoom from "./game-room"

/** Room command bugs fixed since 7.0. */

test("no item can be dropped on a board unit once the fight has started (6c50a450a)", () => {
  const { state, player, units, drop } = createTestPickPhase([
    { name: Pkm.GEODUDE, x: 0, y: 1 },
    { name: Pkm.ODDISH, x: 0, y: 0 }
  ])
  const [onBoard, onBench] = units
  player.items.push(Item.CHARCOAL, Item.MAGNET)
  state.phase = GamePhaseState.FIGHT

  drop(Item.CHARCOAL, onBoard)
  drop(Item.MAGNET, onBench)

  assert.equal(onBoard.items.size, 0)
  assert.deepEqual([...player.items], [Item.CHARCOAL])
  assert.ok(onBench.items.has(Item.MAGNET), "the bench is not fighting")
})

/**
 * The Normal synergy gives Silk Scarves and records the items crafted from
 * them; it takes those items back when its tier drops, and gives them back
 * when the tier is reached again. A Silk Scarf from elsewhere (here Fur Coat)
 * is a spare one: it must not change that record (f897b548c).
 */
function setupNormalScarves() {
  const pickPhase = createTestPickPhase([
    // 3 Normal units: tier 1, 1 Silk Scarf
    { name: Pkm.BUNEARY, x: 0, y: 1 },
    { name: Pkm.SLAKOTH, x: 1, y: 1 },
    { name: Pkm.WHISMUR, x: 2, y: 1 },
    { name: Pkm.GEODUDE, x: 4, y: 1 }, // holds the crafted items
    { name: Pkm.FURFROU, x: 0, y: 0 },
    // 2 more Normal units on the bench, for tier 2
    { name: Pkm.LILLIPUP, x: 5, y: 0 },
    { name: Pkm.BIDOOF, x: 6, y: 0 }
  ])
  const { room, player, units, drop } = pickPhase
  const [, , whismur, geodude, furfrou, lillipup, bidoof] = units
  assert.deepEqual([...player.items], [Item.SILK_SCARF])

  /** Fur Coat: Furfrou, on the bench with full stacks, gives a Silk Scarf. */
  function getSpareScarf() {
    furfrou.stacks = furfrou.stacksRequired
    PassiveEffects[Passive.FUR_COAT]
      ?.filter((effect) => effect instanceof OnStageStartEffect)
      .forEach((effect) => effect.apply({ pokemon: furfrou, player, room }))
  }

  /**
   * Crafts a Silk Scarf of the inventory with a component: on the unit
   * holding the component, or in the inventory without a holder.
   */
  function craft(component: Item, holder?: Pokemon) {
    player.items.push(component)
    if (holder) {
      drop(component, holder)
      drop(Item.SILK_SCARF, holder)
      return
    }
    const command = new OnDragDropCombineCommand()
    command.room = room
    command.state = room.state
    command.execute({
      client: { auth: { uid: player.id }, send() {} } as unknown as Client,
      detail: { itemA: Item.SILK_SCARF, itemB: component }
    })
  }

  return {
    ...pickPhase,
    whismur,
    geodude,
    lillipup,
    bidoof,
    getSpareScarf,
    craft
  }
}

/** Every item the player owns: inventory and held items. */
const owned = (player: Player) =>
  [
    ...player.items,
    ...schemaValues(player.board).flatMap((p) => [...p.items.values()])
  ].sort()

test("losing a Normal tier takes back the item crafted from its scarf, not a spare Silk Scarf (f897b548c)", () => {
  const { player, whismur, geodude, getSpareScarf, craft, move } =
    setupNormalScarves()
  getSpareScarf()
  craft(Item.BLACK_GLASSES, geodude)
  assert.ok(geodude.items.has(Item.BLACK_BELT))

  move(whismur, 2, 0) // Normal tier 0

  assert.deepEqual(owned(player), [Item.SILK_SCARF])

  move(whismur, 2, 1) // Normal tier 1 again

  assert.deepEqual(owned(player), [Item.BLACK_BELT, Item.SILK_SCARF])
})

test("reaching a Normal tier again gives back the item taken, never a copy of an item crafted from a spare Silk Scarf (f897b548c)", () => {
  const { player, whismur, geodude, getSpareScarf, craft, move } =
    setupNormalScarves()
  craft(Item.BLACK_GLASSES, geodude)
  move(whismur, 2, 0) // Normal tier 0: the Black Belt is taken back
  assert.deepEqual(owned(player), [])

  getSpareScarf()
  craft(Item.MAGNET) // in the inventory
  assert.deepEqual([...player.items], [Item.MACH_RIBBON])

  move(whismur, 2, 1) // Normal tier 1 again

  assert.deepEqual(owned(player), [Item.BLACK_BELT, Item.MACH_RIBBON])
})

test("gaining a Normal tier gives a new Silk Scarf, not a copy of an item crafted from a spare one (f897b548c)", () => {
  const { player, geodude, lillipup, bidoof, getSpareScarf, craft, move } =
    setupNormalScarves()
  craft(Item.BLACK_GLASSES, geodude) // from the tier 1 scarf
  getSpareScarf()
  craft(Item.MAGNET) // in the inventory
  getSpareScarf()
  craft(Item.CHARCOAL, geodude)

  move(lillipup, 5, 1)
  move(bidoof, 6, 1) // Normal tier 2: one more Silk Scarf

  assert.deepEqual(owned(player), [
    Item.BLACK_BELT,
    Item.EXPLOSIVE_BAND,
    Item.MACH_RIBBON,
    Item.SILK_SCARF
  ])
})

test("a Double Up trade gives the Atlas items back to their owner (53e24a469)", () => {
  const state = createTestGameState()
  const [playerA, playerB] = ["player-a", "player-b"].map((id) =>
    createTestPlayer(state, id)
  )
  const tradeSpot = (player: Player, name: Pkm, items: Item[]) => {
    const pokemon = PokemonFactory.createPokemonFromName(name, player)
    pokemon.positionX = BOARD_WIDTH - 1
    pokemon.positionY = 0
    items.forEach((item) => pokemon.items.add(item))
    player.board.set(pokemon.id, pokemon)
    return pokemon
  }
  const pokemonA = tradeSpot(playerA, Pkm.GEODUDE, [
    Item.STAR_PIECE,
    Item.CHOICE_SPECS
  ])
  const pokemonB = tradeSpot(playerB, Pkm.ODDISH, [])
  const room = {
    state,
    broadcast() {},
    checkEvolutionsAfterPokemonAcquired() {}
  } as unknown as GameRoom

  GameRoom.prototype.tradePokemonWithPartner.call(room, playerA, playerB)

  assert.ok(playerB.board.has(pokemonA.id))
  assert.ok(playerA.board.has(pokemonB.id))
  assert.deepEqual([...pokemonA.items.values()], [Item.CHOICE_SPECS])
  assert.deepEqual([...playerA.items], [Item.STAR_PIECE])
})

/** The OnUpdatePhaseCommand of a test room, to run its phase steps. */
function phaseCommand(room: GameRoom) {
  const command = new OnUpdatePhaseCommand()
  command.room = room
  command.state = room.state
  return command
}

test("a Pokémon training in the dojo comes back even when its return stage is skipped (52d2ed66e)", () => {
  const { room, state, player, units, drop } = createTestPickPhase([
    { name: Pkm.GEODUDE, x: 3, y: 1 }
  ])
  const [geodude] = units
  const { maxHP } = geodude
  const command = phaseCommand(room)

  state.stageLevel = 15
  player.items.push(Item.BRONZE_DOJO_TICKET)
  drop(Item.BRONZE_DOJO_TICKET, geodude) // 3 stages of training: back at stage 18
  assert.equal(player.board.get(geodude.id)?.name, Pkm.SUBSTITUTE)

  state.stageLevel = 16
  command.updatePlayerBetweenStages(player)
  assert.equal(player.pokemonsTrainingInDojo.length, 1, "still training")

  // Grovyle, met in town at stage 17, skips 2 stages: 17 -> 19
  state.stageLevel = 19
  command.updatePlayerBetweenStages(player)

  assert.equal(player.pokemonsTrainingInDojo.length, 0)
  assert.equal(player.board.get(geodude.id), geodude, "back on the board")
  assert.deepEqual([geodude.positionX, geodude.positionY], [3, 1])
  assert.equal(geodude.maxHP, maxHP + 50, "bronze ticket bonus")
})

test("Dusknoir claims the Emera of the 2 stages after it is met in town (d6aeee986)", () => {
  const { room, state } = createTestRoom()
  // 2 players alive, so that the game goes on after each fight
  const [player] = ["player", "opponent"].map((id) =>
    createTestPlayer(state, id)
  )
  const command = phaseCommand(room)
  state.townEncounter = TownEncounters.DUSKNOIR // met in town at stage 22

  const emeraFromFight = (stage: number) => {
    state.stageLevel = stage
    const emera = player.atlasManager.emera
    command.stopFightingPhase()
    return player.atlasManager.emera - emera
  }

  // stage 24 is a PvE stage: no Emera anyway
  assert.deepEqual([22, 23, 25].map(emeraFromFight), [0, 0, 1])
})

test("a Synergy Gem picked from a choice gives its bonus synergy (0fd7c3cbc)", () => {
  const { room, state } = createTestRoom()
  const player = createTestPlayer(state, "player")

  // the Sableye Atlas node offers a choice of 3 Synergy Gems
  const connection = AtlasTree.connections.find(
    (c) => c.from === "sableye" || c.to === "sableye"
  )!
  player.atlasManager.unlockedNodes.add(
    connection.from === "sableye" ? connection.to : connection.from
  )
  player.atlasManager.emera++
  player.atlasManager.unlockNode("sableye", player, room)
  const choice = player.choices.at(-1)!
  const gem = choice.items.at(0)!
  assert.ok(isIn(SynergyGems, gem))

  GameRoom.prototype.pickChoice.call(room, player.id, choice.id, 0)

  assert.deepEqual([...player.items], [gem])
  assert.equal(player.synergies.get(SynergyGivenByGem[gem]), 1)
})
