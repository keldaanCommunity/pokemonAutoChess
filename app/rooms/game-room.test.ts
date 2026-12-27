import assert from "node:assert/strict"
import { test } from "node:test"
import { BOARD_WIDTH } from "../config"
import { AtlasTree } from "../config/game/atlas"
import {
  addToBoard,
  createTestGameState,
  createTestPlayer,
  createTestRoom
} from "../core/test-helpers"
import type Player from "../models/colyseus-models/player"
import {
  Item,
  RemovableItems,
  SynergyGems,
  SynergyGivenByGem
} from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { isIn } from "../utils/array"
import GameRoom from "./game-room"

/**
 * Two Double Up partners trade the units on their trade spot: a Geodude
 * holding these items, for an Oddish.
 */
function tradeGeodude(items: Item[]) {
  const state = createTestGameState()
  const [playerA, playerB] = ["player-a", "player-b"].map((id) =>
    createTestPlayer(state, id)
  )
  const tradeSpot = (player: Player, name: Pkm, items: Item[]) =>
    addToBoard(player, { name, x: BOARD_WIDTH - 1, y: 0, items })
  const geodude = tradeSpot(playerA, Pkm.GEODUDE, items)
  const oddish = tradeSpot(playerB, Pkm.ODDISH, [])
  const room = {
    state,
    broadcast() {},
    checkEvolutionsAfterPokemonAcquired() {}
  } as unknown as GameRoom

  GameRoom.prototype.tradePokemonWithPartner.call(room, playerA, playerB)

  assert.ok(playerB.board.has(geodude.id))
  assert.ok(playerA.board.has(oddish.id))
  return { geodude, owner: playerA }
}

test("a Double Up trade gives the Atlas items back to their owner (53e24a469)", () => {
  const { geodude, owner } = tradeGeodude([Item.STAR_PIECE, Item.CHOICE_SPECS])

  assert.deepEqual([...geodude.items.values()], [Item.CHOICE_SPECS])
  assert.deepEqual([...owner.items], [Item.STAR_PIECE])
})

test("a Double Up trade gives the Silk Scarf back to its owner (9ec212731)", () => {
  const { geodude, owner } = tradeGeodude([Item.SILK_SCARF, Item.CHOICE_SPECS])

  assert.deepEqual([...geodude.items.values()], [Item.CHOICE_SPECS])
  assert.deepEqual([...owner.items], [Item.SILK_SCARF])
})

test("a Double Up trade gives the removable items back to their owner (4395b8c11)", () => {
  for (const item of RemovableItems) {
    const { geodude, owner } = tradeGeodude([item, Item.CHOICE_SPECS])

    assert.deepEqual([...geodude.items.values()], [Item.CHOICE_SPECS], item)
    assert.deepEqual([...owner.items], [item])
  }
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
