import assert from "node:assert/strict"
import { test } from "node:test"
import { MapSchema } from "@colyseus/schema"
import { ExpTable, getBaseAltForm } from "../config"
import { Pkm } from "../types/enum/Pokemon"
import { SpecialGameRule } from "../types/enum/SpecialGameRule"
import { TownEncounters } from "../types/enum/TownEncounter"
import { getAltFormForPlayer } from "./alt-form-logic"
import { AtlasNodeEffects } from "./atlas"
import { MiniGame } from "./mini-game"
import { assignStarters } from "./pools"
import { createTestPlayer, createTestRoom, seededRandom } from "./test-helpers"

/** Pick phase bugs fixed since 7.0: experience, starters, town encounters. */

test("the experience left when reaching the max level is not kept for Awakening's level 10 (a9a2898fb)", () => {
  const { room, state } = createTestRoom()
  const player = createTestPlayer(state, "player")
  const xp = player.experienceManager
  xp.level = 8
  xp.expNeeded = ExpTable[8]
  xp.experience = ExpTable[8] - 4

  xp.addExperience(4 + 20) // reaches level 9, the max: 20 XP too many

  assert.equal(xp.level, 9)
  assert.equal(xp.experience, 0)

  AtlasNodeEffects.awakening?.(player, room) // max level is now 10
  xp.addExperience(4)

  assert.equal(xp.level, 9)
  assert.equal(xp.experience, 4)
})

test("starters only offer the player's own alternative form (d16f05586)", (t) => {
  t.mock.method(Math, "random", seededRandom(7))
  const { state } = createTestRoom()
  const player = createTestPlayer(state, "player")
  // Bidoof: uncommon starters, a pool with every Flabébé form
  state.townEncounter = TownEncounters.BIDOOF
  const playerForm = getAltFormForPlayer(Pkm.FLABEBE, player)

  const flabebes = new Set<string>()
  for (let i = 0; i < 50; i++) {
    player.choices.clear()
    assignStarters(player, state, [])
    for (const proposition of player.choices[0].pokemons) {
      if (getBaseAltForm(proposition as Pkm) === Pkm.FLABEBE) {
        flabebes.add(proposition)
      }
    }
  }

  assert.deepEqual([...flabebes], [playerForm])
})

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
