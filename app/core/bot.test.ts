import assert from "node:assert/strict"
import { test } from "node:test"
import { BotV2 } from "../models/mongo-models/bot-v2"
import { Ability } from "../types/enum/Ability"
import { Pkm } from "../types/enum/Pokemon"
import { schemaValues } from "../utils/schemas"
import Bot from "./bot"
import { createTestPlayer, createTestRoom } from "./test-helpers"

test("the Vespiquen of a bot has the order and the range of its row, as if a player had placed it (62d5ae9f4)", async (t) => {
  const { room, state } = createTestRoom()
  const board = [1, 2, 3].map((y) => ({ name: Pkm.VESPIQUEN, x: 0, y }))
  t.mock.method(BotV2, "findOne", async () => ({
    steps: [{ board, roundsRequired: 0 }]
  }))
  const player = createTestPlayer(state, "bot")

  new Bot(player, room)
  await new Promise((resolve) => setTimeout(resolve)) // the scenario is loaded

  assert.deepEqual(
    schemaValues(player.board).map((p) => [p.positionY, p.skill, p.range]),
    [
      [1, Ability.ATTACK_ORDER, 3],
      [2, Ability.HEAL_ORDER, 2],
      [3, Ability.DEFEND_ORDER, 1]
    ]
  )
})
