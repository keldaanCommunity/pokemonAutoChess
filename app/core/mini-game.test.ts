import assert from "node:assert/strict"
import { test } from "node:test"
import { MapSchema } from "@colyseus/schema"
import { SpecialGameRule } from "../types/enum/SpecialGameRule"
import { TownEncounters } from "../types/enum/TownEncounter"
import { MiniGame } from "./mini-game"
import { createTestRoom } from "./test-helpers"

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
