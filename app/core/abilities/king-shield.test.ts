import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, statsOf } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/** An Aegislash that cast King's Shield once: it is in its Blade form. */
function createBlade(ap: number, crit: boolean) {
  const battle = createTestBattle()
  const aegislash = battle.spawn(Pkm.AEGISLASH, 3, 1, Team.BLUE_TEAM)
  battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  const shieldForm = statsOf(aegislash)
  const castKingShield = () => {
    AbilityStrategies[Ability.KING_SHIELD].process(
      aegislash,
      battle.board,
      null,
      crit
    )
    battle.advance(1600)
  }
  aegislash.ap = ap
  castKingShield()
  assert.equal(aegislash.name, Pkm.AEGISLASH_BLADE)
  return { aegislash, shieldForm, castKingShield }
}

test("Aegislash changes form with the same stats whatever its AP and critical hits (5d8b9d8e0)", () => {
  for (const [ap, crit] of [
    [0, false],
    [100, true]
  ] as const) {
    const { aegislash, shieldForm, castKingShield } = createBlade(ap, crit)
    const label = `${ap} AP, crit ${crit}`
    assert.deepEqual(
      [aegislash.atk, aegislash.def, aegislash.speDef],
      [shieldForm.atk + 10, shieldForm.def - 5, shieldForm.speDef - 5],
      label
    )

    castKingShield()

    assert.deepEqual(statsOf(aegislash), { ...shieldForm, ap }, label)
  }
})

test("Aegislash in Blade form keeps its stats after a resurrection (5d8b9d8e0)", () => {
  const { aegislash } = createBlade(0, false)
  const before = statsOf(aegislash)

  aegislash.resurrect()

  assert.deepEqual(statsOf(aegislash), before)
})
