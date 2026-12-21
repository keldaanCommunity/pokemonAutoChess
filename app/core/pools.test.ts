import assert from "node:assert/strict"
import { test } from "node:test"
import { getBaseAltForm } from "../config"
import { getPokemonData } from "../models/precomputed/precomputed-pokemon-data"
import { Pkm, PkmFamily } from "../types/enum/Pokemon"
import { TownEncounters } from "../types/enum/TownEncounter"
import { getAltFormForPlayer } from "./alt-form-logic"
import { assignStarters } from "./pools"
import { createTestPlayer, createTestRoom, seededRandom } from "./test-helpers"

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

test("the Azurill encounter offers the starters at their next stage, also when the evolution depends on the player (7c07c790c, 5846c9528)", (t) => {
  t.mock.method(Math, "random", seededRandom(7))
  const { state } = createTestRoom()
  const player = createTestPlayer(state, "player")
  state.townEncounter = TownEncounters.AZURILL

  const offered = new Set<Pkm>()
  for (let i = 0; i < 50; i++) {
    player.choices.clear()
    assignStarters(player, state, [])
    player.choices[0].pokemons.forEach((p) => offered.add(p as Pkm))
  }

  const notEvolved = [...offered].filter((p) => getPokemonData(p).stars !== 2)
  assert.deepEqual(notEvolved, [])
  // Goomy has no fixed evolution: Sligoo or Hisuian Sligoo, by region
  assert.ok(
    [...offered].some((p) => PkmFamily[p] === Pkm.GOOMY),
    "Goomy was offered"
  )
})
