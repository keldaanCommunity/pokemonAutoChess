import assert from "node:assert/strict"
import { test } from "node:test"
import { type Client, LocalDriver, LocalPresence, matchMaker } from "colyseus"
import { BOARD_WIDTH } from "../config"
import { AtlasTree } from "../config/game/atlas"
import {
  addToBoard,
  createTestGameState,
  createTestPlayer,
  createTestRoom
} from "../core/test-helpers"
import type Player from "../models/colyseus-models/player"
import DetailledStatistic from "../models/mongo-models/detailled-statistic-v2"
import UserMetadata from "../models/mongo-models/user-metadata"
import { notificationsService } from "../services/notifications"
import { Title } from "../types"
import { GameMode } from "../types/enum/Game"
import {
  Item,
  RemovableItems,
  SynergyGems,
  SynergyGivenByGem
} from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { isIn } from "../utils/array"
import { OnJoinCommand } from "./commands/game-commands"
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

test("the unholdable items of a player are saved in the game statistics, Repeat Balls and Awakening Emeras included (ef26da28a)", async (t) => {
  const { room, state } = createTestRoom()
  const player = createTestPlayer(state, "player")
  const unholdable = [
    Item.GIMMIGHOUL_COIN,
    Item.REPEAT_BALL,
    Item.AWAKENING_EMERA
  ]
  player.items.push(Item.CHARCOAL, ...unholdable)
  // the account of the player, in the database
  const user = {
    elo: 1000,
    games: 0,
    titles: [Title.COLLECTOR], // its collection is not checked again
    save: async () => {}
  }
  t.mock.method(UserMetadata, "updateOne", async () => {})
  t.mock.method(UserMetadata, "findOne", () => ({ select: async () => user }))
  const saved = t.mock.method(DetailledStatistic, "create", async () => {}).mock
  t.mock.method(notificationsService, "addNotification", () => {}) // new titles
  room.transformToSimplePlayer = GameRoom.prototype.transformToSimplePlayer

  await GameRoom.prototype.updatePlayerAfterGame.call(room, player, false)

  const [statistic] = saved.calls[0].arguments as unknown as [
    { unholdableItems: Item[] }
  ]
  assert.deepEqual(statistic.unholdableItems, unholdable)
})

/** Game rooms without players, opened by the real matchmaker of Colyseus. */
async function openGameRooms(nbRooms: number) {
  await matchMaker.setup(new LocalPresence(), new LocalDriver())
  matchMaker.defineRoomType("game", GameRoom)
  const rooms: GameRoom[] = []
  for (let i = 0; i < nbRooms; i++) {
    const { roomId } = await matchMaker.handleCreateRoom("game", {
      users: {},
      gameMode: GameMode.CUSTOM_LOBBY
    })
    rooms.push(matchMaker.getLocalRoomById(roomId) as GameRoom)
  }
  return rooms
}

test("a game room releases the view of a client when it reconnects, and all its views when it closes (25306e715)", async (t) => {
  const [room] = await openGameRooms(1)
  // 2 players alive: the game is not finished
  const players = ["player-a", "player-b"].map((id) =>
    createTestPlayer(room.state, id)
  )
  /** The player joins the room. Returns the calls that release their view. */
  const join = async ({ id }: Player) => {
    const client = { sessionId: `session of ${id}`, auth: { uid: id } }
    const command = new OnJoinCommand()
    command.room = room
    command.state = room.state
    await command.execute({ client: client as unknown as Client })
    const { view } = client as unknown as Client
    assert.ok(view)
    return t.mock.method(view, "dispose").mock
  }
  const released = (views: Array<Awaited<ReturnType<typeof join>>>) =>
    views.map((dispose) => dispose.callCount())

  const views = [await join(players[0]), await join(players[1])]
  assert.deepEqual(released(views), [0, 0])

  views.push(await join(players[0])) // reconnects, with the same session
  assert.deepEqual(released(views), [1, 0, 0])

  await room.disconnect()
  assert.deepEqual(released(views), [1, 1, 1])
})

// not the test of a bug: 5a20a5746 changed how the room listens to this event
test("a game room closes when it is deleted, not when another one is", async () => {
  const [deleted, other] = await openGameRooms(2)
  const isOpen = ({ roomId }: GameRoom) =>
    matchMaker.getLocalRoomById(roomId) !== undefined

  matchMaker.presence.publish("room-deleted", deleted.roomId)
  await new Promise((resolve) => setTimeout(resolve)) // the room is closed

  assert.deepEqual([deleted, other].map(isOpen), [false, true])
  await other.disconnect()
  assert.deepEqual([deleted, other].map(isOpen), [false, false])
})
