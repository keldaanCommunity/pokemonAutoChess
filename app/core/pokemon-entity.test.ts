import assert from "node:assert/strict"
import { test } from "node:test"
import { EffectConfigs } from "../config/game/effects"
import { EffectEnum } from "../types/enum/Effect"
import { AttackType, Team } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { Weather } from "../types/enum/Weather"
import { createTestBattle } from "./test-helpers"

test("Smog lowers the accuracy of the units without making their dodge chance NaN (9140dc345)", () => {
  const battle = createTestBattle({
    weather: Weather.SMOG,
    blue: [{ name: Pkm.MAGIKARP, x: 0, y: 1 }],
    red: [{ name: Pkm.GEODUDE, x: 0, y: 1 }]
  })
  battle.simulation.start()

  for (const unit of battle.units()) {
    assert.ok(
      Number.isFinite(unit.dodge) && unit.dodge > 0,
      `${unit.name} dodge ${unit.dodge}`
    )
  }
})

test("Rocky Helmet and Black Augurite do not reduce TRUE crits, and Black Augurite only reduces the crit bonus (87747a136)", (t) => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  attacker.critPower = 2
  target.items.add(Item.ROCKY_HELMET)
  for (let i = 0; i < 3; i++) battle.redPlayer.items.push(Item.BLACK_AUGURITE)
  const damage = t.mock.method(target.state, "handleDamage").mock
  const lastDamage = () =>
    Math.round(damage.calls.at(-1)!.arguments[0].damage * 100) / 100

  target.handleSpecialDamage(100, battle.board, AttackType.TRUE, attacker, true)
  assert.equal(lastDamage(), 200, "TRUE crit through Rocky Helmet")

  target.items.delete(Item.ROCKY_HELMET)
  target.handleSpecialDamage(
    100,
    battle.board,
    AttackType.SPECIAL,
    attacker,
    true
  )
  assert.equal(lastDamage(), 170, "3 Black Augurites: crit bonus -30%")
})

test("Spike Armor and Shell Trap crit with the luck of their holder, and Spike Armor has a 4 star tier (811ab5642, b1f4fd66b)", (t) => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const holder = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM, { stars: 4 })
  holder.status.spikeArmor = true
  holder.effects.add(EffectEnum.SHELL_TRAP)
  holder.effects.add(EffectEnum.ABILITY_CRIT)
  holder.critChance = 50
  holder.critPower = 2
  attacker.luck = -100 // 50% crit chance becomes 25% with the attacker's luck
  t.mock.method(Math, "random", () => 0.4)
  const spikeArmor = t.mock.method(attacker, "handleDamage").mock
  const shellTrap = t.mock.method(attacker, "handleSpecialDamage").mock

  attacker.onHit({
    target: holder,
    board: battle.board,
    totalTakenDamage: 10,
    physicalDamage: 10,
    specialDamage: 0,
    trueDamage: 0
  })

  const [{ damage }] = spikeArmor.calls[0].arguments
  assert.equal(damage, holder.def * 2 * 2, "DEF x2 at 4 stars, crit x2")
  assert.equal(shellTrap.calls[0].arguments[4], true, "Shell Trap crit")
})

test("Strange Steam boosts special damage only (b27186ff0)", (t) => {
  const battle = createTestBattle()
  const attacker = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)
  const target = battle.spawn(Pkm.SNORLAX, 3, 2, Team.RED_TEAM)
  attacker.effects.add(EffectEnum.STRANGE_STEAM)
  const damage = t.mock.method(target.state, "handleDamage").mock
  const dealt = (attackType: AttackType) => {
    target.handleSpecialDamage(100, battle.board, attackType, attacker, false)
    return damage.calls.at(-1)!.arguments[0].damage
  }

  assert.equal(dealt(AttackType.PHYSICAL), 100)
  assert.equal(dealt(AttackType.TRUE), 100)
  assert.equal(
    dealt(AttackType.SPECIAL),
    100 * (1 + EffectConfigs.STRANGE_STEAM.damageBonusPercent / 100)
  )
})

test("losing max HP does not remove HP, except the HP above the new max HP (3fbb9e447)", () => {
  const battle = createTestBattle()
  const unit = battle.spawn(Pkm.SNORLAX, 3, 1, Team.BLUE_TEAM)
  const enemy = battle.spawn(Pkm.MAGIKARP, 3, 2, Team.RED_TEAM)
  unit.maxHP = 200

  for (const [hp, hpLeft] of [
    [100, 100],
    [190, 150]
  ]) {
    unit.maxHP = 200
    unit.hp = hp
    unit.addMaxHP(-50, enemy, 0, false)
    assert.deepEqual([unit.maxHP, unit.hp], [150, hpLeft], `${hp} HP`)
  }
})

test("melee Dark units start the fight with a shorter cooldown than the others, to jump first (39e340ba0)", () => {
  const battle = createTestBattle()
  const [melee, ranged, notDark] = [Pkm.POOCHYENA, Pkm.DEINO, Pkm.MAGIKARP].map(
    (name, x) => battle.spawn(name, x, 1, Team.BLUE_TEAM)
  )
  assert.equal(melee.range, 1)
  assert.ok(ranged.range > 1)

  assert.equal(melee.cooldown, 300)
  for (const unit of [ranged, notDark]) {
    assert.ok(unit.cooldown > 300, `${unit.name}: ${unit.cooldown}`)
  }
})
