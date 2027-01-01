import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import { SynergyTiers } from "../config"
import { EffectConfigs } from "../config/game/effects"
import { Team } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { Synergy } from "../types/enum/Synergy"
import { Weather } from "../types/enum/Weather"
import Simulation from "./simulation"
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
  const [unit] = battle.blueUnits()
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

test("Light effects are not applied outside the spotlight", () => {
  const battle = createTestBattle()
  const unit = battle.spawn(Pkm.CHINCHOU, 3, 2, Team.BLUE_TEAM)
  battle.bluePlayer.lightX = 0
  battle.bluePlayer.lightY = 0
  assert.equal(unit.inSpotlight, false)
  const initialStats = [unit.atk, unit.ap, unit.def, unit.speDef]

  for (const effect of SynergyTiers[Synergy.LIGHT]) {
    battle.simulation.applyEffect(unit, effect)
    assert.equal(unit.effects.has(effect), false, effect)
  }

  assert.equal(unit.status.light, false)
  assert.deepEqual([unit.atk, unit.ap, unit.def, unit.speDef], initialStats)
})

test("a Tidal Wave hits a unit once, even if it moves to a cell the wave has not reached yet (250cb9799)", (t: TestContext) => {
  for (const teleports of [false, true]) {
    const battle = createTestBattle()
    // the red wave goes through the cells from (0, 0) to (7, 0) first
    const darmanitan = battle.spawn(Pkm.DARMANITAN, 1, 0, Team.BLUE_TEAM)
    // below 30% HP after the hit, Darmanitan teleports to the far corner (7, 0)
    if (teleports) darmanitan.hp = Math.floor(0.32 * darmanitan.maxHP)
    const hits = t.mock.method(darmanitan, "handleDamage")

    battle.simulation.triggerTidalWave(Team.RED_TEAM, 1)

    assert.deepEqual(
      [darmanitan.positionX, darmanitan.positionY],
      teleports ? [7, 0] : [1, 0]
    )
    assert.equal(hits.mock.callCount(), 1, `teleports: ${teleports}`)
  }
})

test("a PvE fight neither resets nor extends the streak of a player (aac4c5f52)", () => {
  const { bluePlayer, room } = createTestBattle()
  const fight = (opponent: "pve" | "player", won: boolean) => {
    const { redPlayer } = createTestBattle({
      red: [{ name: Pkm.MAGIKARP, x: 0, y: 1 }]
    })
    bluePlayer.opponentId = opponent === "pve" ? "pve" : redPlayer.id
    const simulation = new Simulation(
      "simulation",
      room,
      bluePlayer,
      opponent === "pve" ? { id: "pve", board: redPlayer.board } : redPlayer,
      9,
      Weather.NEUTRAL
    )
    bluePlayer.simulationId = simulation.id
    if (won) simulation.redTeam.clear()
    simulation.winnerId = won ? bluePlayer.id : simulation.redPlayerId
    simulation.onFinish()
    return bluePlayer.streak
  }

  assert.deepEqual(
    [
      fight("player", true),
      fight("player", true),
      fight("pve", true),
      fight("pve", false),
      fight("player", true),
      fight("player", false)
    ],
    [0, 1, 1, 1, 2, 0]
  )
})
