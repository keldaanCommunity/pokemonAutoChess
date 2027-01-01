import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import {
  type Client,
  type IRoomCache,
  LocalDriver,
  LocalPresence,
  matchMaker
} from "colyseus"
import { Transfer } from "../types"
import CustomLobbyRoom from "./custom-lobby-room"

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

const room = (roomId: string, type: string, age?: number) =>
  ({
    roomId,
    metadata: {
      type,
      gameStartedAt: age ? new Date(Date.now() - age).toISOString() : null
    }
  }) as unknown as IRoomCache

/**
 * Runs the clean up of a lobby once, with its real cron job. `queried` are the
 * rooms in the snapshot of the query, `alive` the ids of the rooms that the
 * driver still has once the clean up checks them.
 */
async function cleanUp(
  t: TestContext,
  {
    listed,
    queried,
    alive
  }: { listed: IRoomCache[]; queried: IRoomCache[]; alive: string[] }
) {
  await matchMaker.setup(new LocalPresence(), new LocalDriver())
  t.mock.method(matchMaker.driver, "query", async () => queried)
  t.mock.method(matchMaker.driver, "has", async (roomId: string) =>
    alive.includes(roomId)
  )
  const mode = process.env.MODE
  process.env.MODE = "dev" // the cron jobs run on one process only
  const lobby = new CustomLobbyRoom()
  lobby.presence = matchMaker.presence
  const removed: string[] = []
  lobby.clients.push({
    send: (type: string, roomId: string) => {
      if (type === Transfer.REMOVE_ROOM) removed.push(roomId)
    }
  } as unknown as Client)
  lobby.rooms = listed
  try {
    lobby.initCronJobs()
    const [cleanUpJob] = lobby.cleanUpCronJobs
    cleanUpJob.fireOnTick()
    await new Promise((resolve) => setTimeout(resolve)) // the clean up is done
  } finally {
    lobby.cleanUpCronJobs.forEach((job) => job.stop())
    process.env.MODE = mode
    if (mode === undefined) delete process.env.MODE
  }
  return { rooms: lobby.rooms.map((r) => r.roomId), removed }
}

test("the lobby clean up removes all the rooms that ended or are gone, and only them (045f56990)", async (t) => {
  const live = [
    room("open preparation", "preparation"),
    room("live game", "game", 20 * MINUTE),
    room("starting preparation", "preparation", 1000)
  ]
  const ended = [
    room("old game", "game", 2 * DAY),
    room("started preparation 1", "preparation", 2 * MINUTE),
    room("started preparation 2", "preparation", 2 * MINUTE)
  ]
  const gone = room("gone game", "game", 2 * DAY)

  const { rooms, removed } = await cleanUp(t, {
    // rooms to remove in a row, each followed by a live one
    listed: [ended[1], ended[2], live[0], gone, live[1], ended[0], live[2]],
    queried: [...live, ...ended],
    alive: [...live, ...ended].map((r) => r.roomId)
  })

  assert.deepEqual(
    rooms,
    live.map((r) => r.roomId)
  )
  assert.deepEqual(removed.sort(), [...ended, gone].map((r) => r.roomId).sort())
})

test("the lobby clean up keeps a room listed again after the rooms were queried (045f56990)", async (t) => {
  const backAgain = room("back again", "game", 20 * MINUTE)
  for (const alive of [[], ["back again"]]) {
    const { rooms } = await cleanUp(t, {
      listed: [backAgain],
      queried: [], // it was missing at that time
      alive
    })
    assert.deepEqual(rooms, alive)
  }
})
