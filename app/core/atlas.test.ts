import assert from "node:assert/strict"
import { test } from "node:test"
import { type AtlasNodeId, AtlasTree } from "../config/game/atlas"
import type Player from "../models/colyseus-models/player"
import { GameMode } from "../types/enum/Game"
import { Berries, Item, Mushrooms, Sweets } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { schemaValues } from "../utils/schemas"
import {
  addToBoard,
  createTestPlayer,
  createTestRoom,
  seededRandom
} from "./test-helpers"

/**
 * Atlas nodes are unlocked through the real AtlasManager.unlockNode, as when
 * the player spends an Emera.
 */

function setupAtlas(gameMode = GameMode.CUSTOM_LOBBY) {
  const { room, state } = createTestRoom()
  state.gameMode = gameMode
  const player = createTestPlayer(state, "player")
  const partner = createTestPlayer(state, "partner")
  player.doubleUpPartnerId = partner.id
  partner.doubleUpPartnerId = player.id

  /** Spends an Emera on a node, next to an already unlocked one. */
  function unlock(nodeId: AtlasNodeId, who: Player = player) {
    const connection = AtlasTree.connections.find(
      (c) => c.from === nodeId || c.to === nodeId
    )!
    const neighbour =
      connection.from === nodeId ? connection.to : connection.from
    who.atlasManager.unlockedNodes.add(neighbour)
    who.atlasManager.emera++
    who.atlasManager.unlockNode(nodeId, who, room)
  }

  return { room, state, player, partner, unlock }
}

test("Celebi gives back the HP lost in the last defeat", () => {
  const { player, unlock } = setupAtlas()
  player.life = 60
  player.roundDamages.push(25, 15) // two defeats, the last one cost 15 HP

  unlock("celebi")

  assert.equal(player.life, 75)
})

test("in Double Up, Celebi gives back half the HP lost and the partner shares it (650e08c72, ff46bda55)", () => {
  const { player, partner, unlock } = setupAtlas(GameMode.DOUBLE_UP)
  player.life = partner.life = 60 // partners share their HP
  player.roundDamages.push(16)

  unlock("celebi")

  assert.equal(player.life, 68)
  assert.equal(partner.life, 68)
})

test("in Double Up, Regirock heals half its 15 HP and the partner shares it (320945f8b)", () => {
  const { player, partner, unlock } = setupAtlas(GameMode.DOUBLE_UP)
  player.life = partner.life = 60

  unlock("regirock")

  assert.equal(player.life, 68) // 15 / 2, rounded up
  assert.equal(partner.life, 68)
})

test("Munchlax gives actual dishes, never the generic Mushrooms, Sweets or Berries (a6728b4e6)", (t) => {
  t.mock.method(Math, "random", seededRandom(7))
  const generic: Item[] = [Item.MUSHROOMS, Item.SWEETS, Item.BERRIES]
  const specific: Item[] = [...Mushrooms, ...Sweets, ...Berries]
  let specificGiven = 0

  for (let i = 0; i < 50; i++) {
    const { player, unlock } = setupAtlas()
    unlock("munchlax")
    assert.equal(player.items.length, 5)
    assert.deepEqual(
      player.items.filter((item) => generic.includes(item)),
      []
    )
    specificGiven += player.items.filter((item) =>
      specific.includes(item)
    ).length
  }
  assert.ok(specificGiven > 0, "generic dishes were drawn and replaced")
})

test("Awakening evolves the common and uncommon Pokémon on the board, not on the bench (b022e862d)", () => {
  const { player, unlock } = setupAtlas()
  addToBoard(player, { name: Pkm.CHARMANDER, x: 3, y: 1 })
  addToBoard(player, { name: Pkm.SQUIRTLE, x: 4, y: 0 }) // bench

  unlock("awakening")

  const names = schemaValues(player.board).map((p) => p.name)
  assert.deepEqual(names.sort(), [Pkm.CHARMELEON, Pkm.SQUIRTLE].sort())
})

test("a dead player cannot unlock Atlas nodes (efce183f6)", () => {
  const { player, unlock } = setupAtlas()
  player.life = 0

  unlock("regirock")

  assert.equal(player.atlasManager.unlockedNodes.has("regirock"), false)
  assert.equal(player.atlasManager.emera, 1, "the Emera is not spent")
})

test("Awakening does not evolve the copies merged by an evolution it just caused (db0b7ba81)", () => {
  const { player, unlock } = setupAtlas()
  // the Pidgey becomes a 3rd Pidgeotto: the three merge into a Pidgeot
  addToBoard(player, { name: Pkm.PIDGEY, x: 2, y: 1 })
  addToBoard(player, { name: Pkm.PIDGEOTTO, x: 3, y: 1 })
  addToBoard(player, { name: Pkm.PIDGEOTTO, x: 4, y: 1 })

  unlock("awakening")

  const names = schemaValues(player.board).map((p) => p.name)
  assert.deepEqual(names, [Pkm.PIDGEOT])
})
