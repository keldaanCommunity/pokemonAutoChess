import assert from "node:assert/strict"
import { test } from "node:test"
import { MaxTroopersPerPkm } from "../../config"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("the first Mountain Gale of Avalugg also throws the Bergmites of the bench, up to 4 (91ae727c0)", (t) => {
  const hits = (bergmites: number) => {
    const battle = createTestBattle({
      blue: [
        { name: Pkm.AVALUGG, x: 3, y: 1 },
        ...Array.from({ length: bergmites }, (_, x) => ({
          name: Pkm.BERGMITE,
          x,
          y: 0
        }))
      ]
    })
    const [avalugg] = battle.blueUnits()
    const target = battle.spawn(Pkm.SNORLAX, 3, 1, Team.RED_TEAM)
    const damage = t.mock.method(target, "handleSpecialDamage", noDamage).mock

    return ["first cast", "second cast"].map(() => {
      const before = damage.callCount()
      AbilityStrategies[Ability.MOUNTAIN_GALE].process(
        avalugg,
        battle.board,
        target,
        false
      )
      battle.advance(4000)
      return damage.callCount() - before
    })
  }

  const [alone] = hits(0)
  assert.ok(alone > 0)
  assert.deepEqual(hits(2), [alone + 2, alone])
  const max = MaxTroopersPerPkm[Pkm.AVALUGG]
  assert.deepEqual(hits(max + 1), [alone + max, alone])
})
