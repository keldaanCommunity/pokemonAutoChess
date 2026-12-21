import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { AttackType, Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle, noDamage } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("an attack locked on deals its usual damage plus 200% of the ATK as true damage (82fb128b3)", (t: TestContext) => {
  t.mock.method(Math, "random", () => 0.99) // no crit
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MACHOP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  const attack = () => {
    const hits = t.mock.method(target, "handleDamage", noDamage)
    attacker.state.attack(attacker, battle.board, target)
    hits.mock.restore()
    return Object.fromEntries(
      hits.mock.calls.map(({ arguments: [hit] }) => [
        hit!.attackType,
        hit!.damage
      ])
    )
  }
  const usual = attack()

  AbilityStrategies[Ability.LOCK_ON].process(
    attacker,
    battle.board,
    target,
    false
  )

  assert.deepEqual(attack(), {
    ...usual,
    [AttackType.TRUE]: 2 * attacker.atk
  })
})
