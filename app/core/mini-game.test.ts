import assert from "node:assert/strict"
import { test } from "node:test"
import { MapSchema } from "@colyseus/schema"
import { ItemCarouselStages } from "../config"
import { TownEncountersByStage } from "../config/game/town-encounters"
import type { FloatingItem } from "../models/colyseus-models/floating-item"
import type { PokemonAvatarModel } from "../models/colyseus-models/pokemon-avatar"
import { SpecialGameRule } from "../types/enum/SpecialGameRule"
import { TownEncounters } from "../types/enum/TownEncounter"
import { MiniGame } from "./mini-game"
import { createTestPlayer, createTestRoom } from "./test-helpers"

function stageZeroEncounter(specialGameRule: SpecialGameRule | null) {
  const { room, state } = createTestRoom()
  state.stageLevel = 0
  state.specialGameRule = specialGameRule
  const miniGame = new MiniGame(room)
  miniGame.create(
    new MapSchema(),
    new MapSchema(),
    new MapSchema(),
    new MapSchema()
  )
  miniGame.initialize(state, room)
  return state.townEncounter
}

test("no stage 0 town encounter with a special rule, in scribble games (0573957c9)", (t) => {
  t.mock.method(Math, "random", () => 0) // the first stage 0 encounter

  assert.equal(stageZeroEncounter(null), TownEncounters.AZURILL)
  assert.equal(stageZeroEncounter(SpecialGameRule.UNIQUE_STARTER), null)
})

test("the chances of the town encounters of a stage do not exceed 1 (d3b37cd51)", () => {
  for (const [stage, encounters] of Object.entries(TownEncountersByStage)) {
    // what is left of 1 is the chance to get no encounter
    const total = Object.values(encounters).reduce((sum, n) => sum + n, 0)
    assert.ok(total <= 1, `stage ${stage}: ${total}`)
  }
})

test("two players who took no item in the carousel get different leftover items (23cdb23a7)", (t) => {
  const { room, state } = createTestRoom()
  state.stageLevel = ItemCarouselStages[0]
  const players = ["player-a", "player-b"].map((id) =>
    createTestPlayer(state, id)
  )
  const miniGame = new MiniGame(room)
  const avatars = new MapSchema<PokemonAvatarModel>()
  const items = new MapSchema<FloatingItem>()
  miniGame.create(avatars, items, new MapSchema(), new MapSchema())
  miniGame.initialize(state, room)
  state.townEncounter = null // no town encounter selling the items
  assert.ok(items.size >= players.length)
  // the carousel removes the avatars when it stops
  const playerAvatars = players.map((player) => avatars.get(player.id)!)
  t.mock.method(Math, "random", () => 0) // both would pick the first item left

  miniGame.stop(state)

  const [itemA, itemB] = playerAvatars.map((avatar) => avatar.itemId)
  assert.ok(itemA && itemB)
  assert.notEqual(itemA, itemB)
})
