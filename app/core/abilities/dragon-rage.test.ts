import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { PeriodicEffect } from "../effects/effect"
import type { PokemonEntity } from "../pokemon-entity"
import { createTestBattle, type TestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

/** Runs the periodic effects of a unit for some seconds, as its state update does. */
function runEffects(battle: TestBattle, unit: PokemonEntity, seconds: number) {
  for (let second = 0; second < seconds; second++) {
    unit.effectsSet.forEach((effect) => {
      if (effect instanceof PeriodicEffect) {
        effect.update(1000, unit, battle.board)
      }
    })
  }
}

/** A Dragon Rage caster alone on the board, with HP to heal. */
function setupCaster() {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.GYARADOS, 3, 1, Team.BLUE_TEAM)
  caster.hp = 1
  const cast = () =>
    AbilityStrategies[Ability.DRAGON_RAGE].process(
      caster,
      battle.board,
      null,
      false
    )
  return { battle, caster, cast }
}

test("at its end, Dragon Rage turns only its own shield into healing (8b435f939)", () => {
  for (const otherShield of [0, 100]) {
    const { battle, caster, cast } = setupCaster()
    caster.addShield(otherShield, caster, 0, false) // from another source

    cast()
    runEffects(battle, caster, 5) // a shield every second
    const given = caster.shield - otherShield
    const hp = caster.hp
    runEffects(battle, caster, 1) // the end

    assert.equal(caster.effects.has(EffectEnum.DRAGON_RAGE), false)
    assert.equal(caster.shield, otherShield, `other shield ${otherShield}`)
    assert.equal(caster.hp, hp + Math.round(given * 0.4))
  }
})

test("casting Dragon Rage again before its end turns its current shield into healing first (355b68fb6)", () => {
  const { caster, cast } = setupCaster()
  cast()
  const given = caster.shield
  const hp = caster.hp

  cast()

  assert.equal(caster.shield, given, "the shield is not stacked")
  assert.equal(caster.hp, hp + Math.round(given * 0.4))
})

test("at its end, Dragon Rage turns all the shield it gave into healing, AP bonus included (82fb128b3)", () => {
  const { battle, caster, cast } = setupCaster()
  caster.ap = 100

  cast()
  runEffects(battle, caster, 5) // a shield every second
  const given = caster.shield
  const hp = caster.hp
  runEffects(battle, caster, 1) // the end

  assert.equal(caster.shield, 0)
  assert.equal(caster.hp, hp + Math.round(given * 0.4))
})
