import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { AttackType, Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"
import { castAbility } from "./cast"

test("Sunsteel Strike lands without the skydiving protection, so it takes retaliation damage (f24fb559b)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
  battle.spawn(Pkm.SNORLAX, 4, 4, Team.RED_TEAM)
  battle.spawn(Pkm.SNORLAX, 5, 4, Team.RED_TEAM)

  castAbility(
    AbilityStrategies[Ability.SUNSTEEL_STRIKE],
    caster,
    battle.board,
    null,
    false
  )
  assert.equal(caster.status.skydiving, true, "untargetable while in the air")

  battle.advance(1050) // impact; the AI (which also clears it) does not run
  assert.equal(caster.status.skydiving, false)

  const hp = caster.hp
  caster.handleSpecialDamage(10, battle.board, AttackType.SPECIAL, null, false)
  assert.ok(caster.hp < hp, "the caster can be damaged after landing")
})
