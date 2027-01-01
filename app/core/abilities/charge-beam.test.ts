import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/** Xurkitree in (3, 1), aiming at the first of 3 adjacent enemies without special defense. */
function setUp(stars: number, ap = 0) {
  const battle = createTestBattle()
  const xurkitree = battle.spawn(Pkm.XURKITREE, 3, 1, Team.BLUE_TEAM, {
    stars,
    ap
  })
  const enemies = [3, 4, 5].map((x) => {
    const enemy = battle.spawn(Pkm.SNORLAX, x, 3, Team.RED_TEAM)
    enemy.maxHP = 1000
    enemy.hp = 1000
    enemy.speDef = 0
    return enemy
  })
  const cast = (crit = false) => {
    const hpBefore = enemies.map(({ hp }) => hp)
    AbilityStrategies[Ability.CHARGE_BEAM].process(
      xurkitree,
      battle.board,
      enemies[0],
      crit
    )
    return enemies.map(({ hp }, i) => hpBefore[i] - hp)
  }
  return { xurkitree, cast }
}

test("Charge Beam gives 10/20/30/40 AP to its user, whatever its AP and critical hits", () => {
  for (const [stars, gain] of [
    [1, 10],
    [2, 20],
    [3, 30],
    [4, 40]
  ]) {
    for (const ap of [0, 100]) {
      for (const crit of [false, true]) {
        const { xurkitree, cast } = setUp(stars, ap)

        cast(crit)

        const message = `${stars} stars, ${ap} AP, crit ${crit}`
        assert.equal(xurkitree.ap, ap + gain, message)
      }
    }
  }
})

test("the AP gained by Charge Beam raises the damage of the next casts, not of the current one", () => {
  const { xurkitree, cast } = setUp(3)

  assert.deepEqual(cast(), [60, 60, 60])
  assert.deepEqual(cast(), [78, 78, 78])
  assert.deepEqual(cast(), [96, 96, 96])
  assert.equal(xurkitree.ap, 90)
})
