import assert from "node:assert/strict"
import { test } from "node:test"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Team } from "../../types/enum/Game"
import { Pkm } from "../../types/enum/Pokemon"
import { createTestBattle } from "../test-helpers"
import { AbilityStrategies } from "./abilities"

test("Spectral Thief keeps the crit chance stolen from Stone Edge when the buff ends (16251e06f)", () => {
  const battle = createTestBattle()
  const thief = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const rock = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM)
  const baseCritChance = rock.critChance
  const thiefCritChance = thief.critChance

  AbilityStrategies[Ability.STONE_EDGE].process(rock, battle.board, null, false)
  assert.equal(rock.critChance, baseCritChance + 20)

  AbilityStrategies[Ability.SPECTRAL_THIEF].process(
    thief,
    battle.board,
    rock,
    false
  )
  assert.equal(rock.critChance, baseCritChance, "the crit buff is stolen")
  assert.equal(thief.critChance, thiefCritChance + 20)

  battle.advance(10_050) // Stone Edge ends (10 s at most)

  assert.equal(rock.effects.has(EffectEnum.STONE_EDGE), false)
  assert.equal(rock.critChance, baseCritChance, "not taken a second time")
  assert.equal(thief.critChance, thiefCritChance + 20)
})
