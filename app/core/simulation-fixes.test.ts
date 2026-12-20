import assert from "node:assert/strict"
import { test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { Transfer } from "../types"
import { EffectEnum } from "../types/enum/Effect"
import { Team } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { canDodge } from "./dodge-logic"
import { PokemonEntity } from "./pokemon-entity"
import { createTestBattle } from "./test-helpers"

/** Fight bugs fixed since 7.0. */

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

test("heals and shields of a unit outside of the teams are not broadcast (41abe5bfc)", () => {
  const battle = createTestBattle()
  const healer = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.BLUE_TEAM)
  const ally = battle.spawn(Pkm.SNORLAX, 1, 0, Team.BLUE_TEAM)
  // a temporary caster, like the Unown of the Unown Spell rule
  const temporary = new PokemonEntity(
    PokemonFactory.createPokemonFromName(Pkm.SNORLAX),
    9,
    2,
    Team.BLUE_TEAM,
    battle.simulation
  )
  const heals = () =>
    battle.broadcasts.filter((b) => b.type === Transfer.POKEMON_HEAL).length

  for (const unit of [temporary, ally]) {
    unit.hp = 10
    unit.handleHeal(50, healer, 0, false)
    unit.addShield(50, healer, 0, false)
    assert.equal(unit.hp, 60)
    assert.equal(unit.shield, 50)
  }

  assert.equal(heals(), 2, "only the ally's heal and shield")
})

test("canDodge: the unit cannot dodge when stopped, against Victini's team, X-Ray Vision or Lock-On (1bbab4742)", () => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MAGIKARP, 0, 0, Team.RED_TEAM)
  const target = battle.spawn(Pkm.PIDGEOT, 3, 3, Team.BLUE_TEAM)
  assert.equal(canDodge(target, attacker), true)
  assert.equal(canDodge(target, null), true)

  const cases: [string, () => void, () => void][] = [
    [
      "paralysis",
      () => (target.status.paralysis = true),
      () => (target.status.paralysis = false)
    ],
    [
      "sleep",
      () => (target.status.sleep = true),
      () => (target.status.sleep = false)
    ],
    [
      "freeze",
      () => (target.status.freeze = true),
      () => (target.status.freeze = false)
    ],
    [
      "locked",
      () => (target.status.locked = true),
      () => (target.status.locked = false)
    ],
    [
      "Victini",
      () => target.effects.add(EffectEnum.VICTINI_PASSIVE),
      () => target.effects.delete(EffectEnum.VICTINI_PASSIVE)
    ],
    [
      "X-Ray Vision",
      () => attacker.items.add(Item.XRAY_VISION),
      () => attacker.items.delete(Item.XRAY_VISION)
    ],
    [
      "Lock-On",
      () => attacker.effects.add(EffectEnum.LOCK_ON),
      () => attacker.effects.delete(EffectEnum.LOCK_ON)
    ]
  ]
  for (const [label, apply, revert] of cases) {
    apply()
    assert.equal(canDodge(target, attacker), false, label)
    revert()
  }
  assert.equal(canDodge(target, attacker), true)
})

test("an enemy of Victini cannot dodge an attack, even with a Flyaway dodge (1bbab4742)", () => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MAGIKARP, 7, 5, Team.RED_TEAM)
  const target = battle.spawn(Pkm.PIDGEOT, 3, 3, Team.BLUE_TEAM)
  target.effects.add(EffectEnum.VICTINI_PASSIVE)
  target.status.triggerFlyawayDodge(2000)
  const hp = target.hp

  attacker.state.attack(attacker, battle.board, target)

  assert.ok(target.hp < hp)
  assert.equal(target.count.dodgeCount, 0)
})
