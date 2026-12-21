import assert from "node:assert/strict"
import test from "node:test"
import { MapSchema } from "@colyseus/schema"
import {
  type TournamentBracketSchema,
  TournamentPlayerSchema,
  TournamentSchema
} from "../models/colyseus-models/tournament"
import { getRemainingPlayers } from "./tournament-logic"

test("the remaining players of a tournament keep their name, avatar, elo and ranks (099797843)", () => {
  const players = new MapSchema<TournamentPlayerSchema>()
  players.set(
    "ash",
    new TournamentPlayerSchema("Ash", "0025/Happy", 1200, [1, 3])
  )
  players.set(
    "gary",
    new TournamentPlayerSchema("Gary", "0133/Normal", 1100, [8], true)
  )
  const tournament = new TournamentSchema(
    "tournament",
    "Test cup",
    new Date().toISOString(),
    players,
    new MapSchema<TournamentBracketSchema>()
  )

  // the eliminated player is left out
  assert.deepEqual(getRemainingPlayers(tournament), [
    {
      id: "ash",
      name: "Ash",
      avatar: "0025/Happy",
      elo: 1200,
      ranks: [1, 3],
      eliminated: false
    }
  ])
})
