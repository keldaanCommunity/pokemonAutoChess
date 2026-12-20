import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { SynergyTiersThresholds } from "../../config/game/synergies"
import { PRECOMPUTED_POKEMONS_PER_TYPE } from "../../models/precomputed/precomputed-types"
import { type Item, SynergyGivenByItem } from "../../types/enum/Item"
import { Pkm, PkmFamily } from "../../types/enum/Pokemon"
import { Synergy } from "../../types/enum/Synergy"
import { Weather } from "../../types/enum/Weather"
import {
  type BoardPokemonSetup,
  DEFAULT_RED_TEAM,
  playFight,
  seededRandom
} from "../test-helpers"

/**
 * Smoke tests: a team reaching the highest tier of each synergy fights a full
 * battle, and a fight is played under each weather.
 */

function teamWithMaxTier(synergy: Synergy): BoardPokemonSetup[] {
  const needed = Math.max(...SynergyTiersThresholds[synergy])
  const families = new Set<Pkm>()
  const team: BoardPokemonSetup[] = []
  for (const pkm of PRECOMPUTED_POKEMONS_PER_TYPE[synergy]) {
    if (team.length >= needed) break
    if (families.has(PkmFamily[pkm])) continue
    families.add(PkmFamily[pkm])
    team.push({ name: pkm, ...slot(team.length) })
  }

  // Not enough families with this synergy (e.g. Stellar): fill the team with
  // other pokemons holding an item that gives the synergy.
  const synergyItem = (
    Object.entries(SynergyGivenByItem) as [Item, Synergy][]
  ).find(([, given]) => given === synergy)?.[0]
  for (const filler of FILLERS) {
    if (team.length >= needed || !synergyItem) break
    if (families.has(PkmFamily[filler])) continue
    families.add(PkmFamily[filler])
    team.push({ name: filler, items: [synergyItem], ...slot(team.length) })
  }
  return team
}

const FILLERS = [Pkm.MACHOP, Pkm.ABRA, Pkm.GASTLY, Pkm.ZUBAT, Pkm.RATTATA]

function slot(index: number) {
  return { x: index % 8, y: 1 + Math.floor(index / 8) }
}

describe("every synergy at max tier can fight", () => {
  for (const synergy of Object.values(Synergy)) {
    test(synergy, (t) => {
      t.mock.method(Math, "random", seededRandom(7))
      const battle = playFight(
        { blue: teamWithMaxTier(synergy), red: DEFAULT_RED_TEAM },
        synergy
      )
      const thresholds = SynergyTiersThresholds[synergy]
      assert.ok(
        (battle.bluePlayer.synergies.get(synergy) ?? 0) >=
          thresholds[thresholds.length - 1],
        `${synergy} should reach its last tier`
      )
    })
  }
})

describe("every weather can be fought in", () => {
  for (const weather of Object.values(Weather)) {
    test(weather, (t) => {
      t.mock.method(Math, "random", seededRandom(7))
      playFight(
        {
          weather,
          blue: [
            { name: Pkm.MACHOP, x: 3, y: 1 },
            { name: Pkm.ABRA, x: 4, y: 2 }
          ],
          red: DEFAULT_RED_TEAM
        },
        weather
      )
    })
  }
})
