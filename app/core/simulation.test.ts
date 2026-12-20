import assert from "node:assert/strict"
import { test } from "node:test"
import { SynergyTiers } from "../config"
import { EffectConfigs } from "../config/game/effects"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { Synergy } from "../types/enum/Synergy"
import { schemaValues } from "../utils/schemas"
import { createTestBattle } from "./test-helpers"

/** Blue wins a fight against a red player holding the Leader's Crest. */
function winAgainstLeadersCrest(isGhostBattle: boolean) {
  const battle = createTestBattle({
    blue: [{ name: Pkm.MAGIKARP, x: 0, y: 1 }],
    red: [{ name: Pkm.MAGIKARP, x: 0, y: 1 }]
  })
  const { simulation, bluePlayer, redPlayer } = battle
  redPlayer.items.push(Item.LEADERS_CREST)
  if (isGhostBattle) {
    // the red player fights somewhere else: only their board is here
    simulation.isGhostBattle = true
    redPlayer.simulationId = "another-simulation"
  }
  const money = bluePlayer.money

  simulation.redTeam.clear() // the red team is knocked out
  simulation.onFinish()

  assert.equal(simulation.winnerId, bluePlayer.id)
  return { gold: bluePlayer.money - money, bluePlayer, redPlayer }
}

test("beating a player's ghost does not take their Leader's Crest (68e9b991b)", () => {
  const { gold, bluePlayer, redPlayer } = winAgainstLeadersCrest(true)

  assert.equal(gold, 1)
  assert.ok(redPlayer.items.includes(Item.LEADERS_CREST))
  assert.equal(bluePlayer.items.includes(Item.LEADERS_CREST), false)
})

test("beating the player themselves takes their Leader's Crest (68e9b991b)", () => {
  const { gold, bluePlayer, redPlayer } = winAgainstLeadersCrest(false)

  assert.equal(gold, 5)
  assert.equal(redPlayer.items.includes(Item.LEADERS_CREST), false)
  assert.ok(bluePlayer.items.includes(Item.LEADERS_CREST))
})

test("Light adds a part of the base ATK, whatever the ATK buffs before it (7a6f1fa00)", () => {
  const battle = createTestBattle({
    blue: [{ name: Pkm.CHINCHOU, x: 3, y: 2 }],
    beforeFight: (bluePlayer) => {
      bluePlayer.lightX = 3
      bluePlayer.lightY = 2
    }
  })
  const [unit] = schemaValues(battle.simulation.blueTeam)
  assert.ok(unit.inSpotlight)
  const { baseAttackBonusPercent } = EffectConfigs.SHINING_RAY
  const bonus = Math.ceil((unit.baseAtk * baseAttackBonusPercent) / 100)

  for (const effect of SynergyTiers[Synergy.LIGHT]) {
    unit.addAttack(20, unit, 0, false) // e.g. an item
    const atk = unit.atk

    battle.simulation.applyEffect(unit, effect)

    assert.equal(unit.atk - atk, bonus, effect)
  }
})
