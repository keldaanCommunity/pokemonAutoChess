import { describe, test } from "node:test"
import { Pkm } from "../types/enum/Pokemon"
import { DEFAULT_RED_TEAM, playFight, seededRandom } from "./test-helpers"

/**
 * Smoke test: every pokemon fights a full battle, so that its ability is cast
 * by the real AI and its passive is triggered in context. It checks that
 * nothing throws and that no unit ends with broken stats.
 */

const pokemons = Object.values(Pkm).filter((pkm) => pkm !== Pkm.DEFAULT)

describe("every pokemon can fight", () => {
  for (const pkm of pokemons) {
    test(pkm, (t) => {
      t.mock.method(Math, "random", seededRandom(7))
      playFight(
        {
          blue: [
            { name: pkm, x: 3, y: 1 },
            { name: Pkm.ABRA, x: 4, y: 2 }
          ],
          red: DEFAULT_RED_TEAM
        },
        pkm
      )
    })
  }
})
