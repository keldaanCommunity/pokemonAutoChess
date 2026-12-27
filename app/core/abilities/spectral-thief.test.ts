import assert from "node:assert/strict"
import { test } from "node:test"
import { ItemStats } from "../../config"
import { Ability } from "../../types/enum/Ability"
import { EffectEnum } from "../../types/enum/Effect"
import { Stat, Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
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

test("Spectral Thief moves the whole Crit Power boost, not 1% of it (01d0f59d7)", () => {
  const battle = createTestBattle()
  const thief = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM, {
    items: [Item.RAZOR_FANG]
  })
  const withoutItem = battle.spawn(Pkm.SNORLAX, 0, 5, Team.RED_TEAM)
  const boost = ItemStats[Item.RAZOR_FANG]![Stat.CRIT_POWER]! / 100
  const thiefCritPower = thief.critPower
  assert.equal(target.critPower, withoutItem.critPower + boost)

  AbilityStrategies[Ability.SPECTRAL_THIEF].process(
    thief,
    battle.board,
    target,
    false
  )

  assert.equal(target.critPower, withoutItem.critPower)
  assert.equal(thief.critPower, thiefCritPower + boost)
})

test("Spectral Thief steals positive AP, and leaves an AP debuff on the target (42e83ec73)", () => {
  for (const ap of [30, -30]) {
    const battle = createTestBattle()
    const thief = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM, { ap })

    AbilityStrategies[Ability.SPECTRAL_THIEF].process(
      thief,
      battle.board,
      target,
      false
    )

    assert.equal(target.ap, Math.min(ap, 0), `target AP ${ap}`)
    assert.equal(thief.ap, Math.max(ap, 0), `target AP ${ap}`)
  }
})

test("a unit robbed by Spectral Thief does not lose the stats of an item a second time when it loses the item (bae90cc05)", () => {
  for (const robbed of [false, true]) {
    const battle = createTestBattle()
    const thief = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
    const target = battle.spawn(Pkm.SNORLAX, 3, 4, Team.RED_TEAM, {
      items: [Item.CHOICE_SPECS]
    })
    assert.equal(target.ap, ItemStats[Item.CHOICE_SPECS]![Stat.AP])
    if (robbed) {
      AbilityStrategies[Ability.SPECTRAL_THIEF].process(
        thief,
        battle.board,
        target,
        false
      )
    }

    target.removeItem(Item.CHOICE_SPECS) // knocked off, for example

    assert.equal(target.ap, 0, `robbed: ${robbed}`)
  }
})
