import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { PeriodicEffect } from "../effects/effect"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Dark Harvest hits the adjacent enemies 3 times in 3 seconds, then ends (076bec108)", (t) => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const enemy = battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)
  const hits = t.mock.method(enemy, "handleSpecialDamage").mock

  AbilityStrategies[Ability.DARK_HARVEST].process(
    caster,
    battle.board,
    null,
    false
  )
  assert.ok(caster.effects.has(EffectEnum.DARK_HARVEST))
  const effect = [...caster.effectsSet].find(
    (e) => e instanceof PeriodicEffect
  )!
  const hitsPerSecond: number[] = []
  for (let second = 1; second <= 5; second++) {
    for (let elapsed = 0; elapsed < 1000; elapsed += 50) {
      // as in the fight loop, only the effects the unit still has are updated
      if (caster.effectsSet.has(effect)) {
        effect.update(50, caster, battle.board)
      }
    }
    hitsPerSecond.push(hits.callCount())
  }

  assert.equal(hitsPerSecond.at(-1), 3, `hits: ${hitsPerSecond}`)
  assert.equal(caster.effects.has(EffectEnum.DARK_HARVEST), false)
})

test("Dark Harvest stops if the caster is KO, silenced or resurrecting", () => {
  for (const during of ["KO", "silence", "resurrection"] as const) {
    const battle = createTestBattle()
    const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    battle.spawn(Pkm.SNORLAX, 3, 3, Team.RED_TEAM)

    AbilityStrategies[Ability.DARK_HARVEST].process(
      caster,
      battle.board,
      null,
      false
    )
    const effect = [...caster.effectsSet].find(
      (e) => e instanceof PeriodicEffect
    )!

    if (during === "KO") {
      battle.knockOut(caster)
    } else if (during === "silence") {
      caster.status.triggerSilence(3000, caster)
    } else {
      caster.status.addResurrection(caster)
      battle.knockOut(caster)
    }

    for (let elapsed = 0; elapsed < 1000; elapsed += 50) {
      if (caster.effectsSet.has(effect)) {
        effect.update(50, caster, battle.board)
      }
    }

    assert.equal(caster.effects.has(EffectEnum.DARK_HARVEST), false)
  }
})
