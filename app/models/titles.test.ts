import assert from "node:assert/strict"
import test from "node:test"
import { MAX_PLAYERS_PER_GAME } from "../config/server/network"
import { createTestGameState, createTestPlayer } from "../core/test-helpers"
import { Title } from "../types"
import type { IUserMetadataMongo } from "../types/interfaces/UserMetadata"
import { updatePlayerTitlesAfterGame } from "./titles"

test("Lone Wolf is earned by winning alone against bots, not by joining such a game (9aab807ed)", () => {
  for (const rank of [1, 2]) {
    const state = createTestGameState()
    const human = createTestPlayer(state, "human")
    const bots = Array.from({ length: MAX_PLAYERS_PER_GAME - 1 }, (_, i) =>
      createTestPlayer(state, `bot-${i}`)
    )
    const user = { level: 0, elo: 1000 } as IUserMetadataMongo
    assert.equal(human.titles.has(Title.LONE_WOLF), false)

    updatePlayerTitlesAfterGame(human, user, rank, [human], bots)

    assert.equal(human.titles.has(Title.LONE_WOLF), rank === 1, `rank ${rank}`)
  }
})
