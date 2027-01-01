import assert from "node:assert/strict"
import { test } from "node:test"
import { getBaseAltForm } from "../config"
import { getPokemonData } from "../models/precomputed/precomputed-pokemon-data"
import { DungeonPMDO } from "../types/enum/Dungeon"
import { Pkm, PkmFamily } from "../types/enum/Pokemon"
import { TownEncounters } from "../types/enum/TownEncounter"
import { getAltFormForPlayer } from "./alt-form-logic"
import { assignLegendaries, assignStarters } from "./pools"
import {
  addToBoard,
  createTestGameState,
  createTestPlayer,
  createTestRoom,
  seededRandom
} from "./test-helpers"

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

test("Hisui Avalugg is in the regional pool only when Bergmite is an additional pick of the game (199ff2d3b)", () => {
  for (const additionalPokemons of [[], [Pkm.BERGMITE]]) {
    const state = createTestGameState()
    const player = createTestPlayer(state, "player")
    state.additionalPokemons.push(...additionalPokemons)
    player.map = DungeonPMDO.BarrenValley // a Rock region

    player.updateRegionalPool(state, true)

    assert.equal(
      player.regionalPokemons.includes(Pkm.HISUI_AVALUGG),
      additionalPokemons.length > 0
    )
  }
})

test("the starters offer Eevee or one of its evolutions once at most, also in the Azurill encounter (2d417352c)", (t) => {
  t.mock.method(Math, "random", () => 0) // Eevee replaces every starter it can
  for (const encounter of [null, TownEncounters.AZURILL]) {
    const { state } = createTestRoom()
    const player = createTestPlayer(state, "player")
    state.townEncounter = encounter

    assignStarters(player, state, [])

    const families = [...player.choices[0].pokemons].map(
      (p) => PkmFamily[p as Pkm]
    )
    assert.equal(
      families.filter((family) => family === Pkm.EEVEE).length,
      1,
      `${encounter}: ${families}`
    )
  }
})

test("a legendary is not offered to the owner of another form of it (6abf29f69)", (t) => {
  t.mock.method(Math, "random", seededRandom(7))
  const owned = [
    Pkm.DARKRAI, // the unit itself
    Pkm.DEOXYS_ATTACK,
    Pkm.ORIGIN_GIRATINA,
    Pkm.PIROUETTE_MELOETTA,
    Pkm.SHAYMIN_SKY,
    Pkm.ULTRA_NECROZMA
  ]
  const families = owned.map((p) => PkmFamily[p])

  /** The families of the owned units among the legendaries offered. */
  const offeredWith = (units: Pkm[]) => {
    const { state } = createTestRoom()
    const player = createTestPlayer(state, "player")
    units.forEach((name, x) => addToBoard(player, { name, x, y: 1 }))
    const offered = new Set<string>()
    for (let i = 0; i < 100; i++) {
      assignLegendaries(player, []).forEach((p) =>
        offered.add(PkmFamily[p as Pkm])
      )
    }
    return families.filter((family) => offered.has(family))
  }

  assert.deepEqual(offeredWith([]), families)
  assert.deepEqual(offeredWith(owned), [])
})
