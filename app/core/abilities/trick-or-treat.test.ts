import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Trick or Treat cast twice in a row gives the target back its ability and stats (4809276db, 246110960)", () => {
  const battle = createTestBattle()
  const caster = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.GEODUDE, 3, 2, Team.RED_TEAM)
  const stats = () => ({
    skill: target.skill,
    index: target.index,
    atk: target.atk,
    def: target.def,
    speDef: target.speDef
  })
  const original = stats()

  for (let cast = 0; cast < 2; cast++) {
    AbilityStrategies[Ability.TRICK_OR_TREAT].process(
      caster,
      battle.board,
      target,
      false
    )
  }
  assert.equal(target.skill, Ability.SPLASH, "turned into a Magikarp")
  battle.advance(3050) // 3 s at 1 star

  assert.deepEqual(stats(), original)
})
