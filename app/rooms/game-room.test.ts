import assert from "node:assert/strict"
import { test } from "node:test"
import { BOARD_WIDTH } from "../config"
import { AtlasTree } from "../config/game/atlas"
import {
  createTestGameState,
  createTestPlayer,
  createTestRoom
} from "../core/test-helpers"
import type Player from "../models/colyseus-models/player"
import PokemonFactory from "../models/pokemon-factory"
import { Item, SynergyGems, SynergyGivenByGem } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { isIn } from "../utils/array"
import GameRoom from "./game-room"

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
