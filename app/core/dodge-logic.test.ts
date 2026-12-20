import assert from "node:assert/strict"
import { test } from "node:test"
import { EffectEnum } from "../types/enum/Effect"
import { Team } from "../types/enum/Game"
import { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { canDodge } from "./dodge-logic"
import { createTestBattle } from "./test-helpers"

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
