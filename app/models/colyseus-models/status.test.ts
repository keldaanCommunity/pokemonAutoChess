import assert from "node:assert/strict"
import { test } from "node:test"
import { StatusConfigs } from "../../config/game/statuses"
import { createTestBattle } from "../../core/test-helpers"
import { Team } from "../../types/enum/Game"
import { Item } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"

test("after Locked, Long Wand gives back its extra range to ranged Fairy units only (0dfce6a75, 3bfcf6e06)", () => {
  const battle = createTestBattle()
  battle.bluePlayer.items.push(Item.LONG_WAND)
  const melee = battle.spawn(Pkm.CLEFAIRY, 2, 1, Team.BLUE_TEAM)
  const ranged = battle.spawn(Pkm.ALOLAN_VULPIX, 4, 1, Team.BLUE_TEAM)

  for (const unit of [melee, ranged]) {
    unit.status.triggerLocked(1000, unit)
    assert.equal(unit.status.locked, true, unit.name)
    unit.status.updateLocked(1000, unit)
  }

  assert.equal(melee.range, melee.baseRange)
  assert.equal(ranged.range, ranged.baseRange + 1)
})

test("Protect is extended by a longer Protect, never shortened (1d4263209, b8f3185bf)", () => {
  const battle = createTestBattle()
  const { status } = battle.spawn(Pkm.MAGIKARP, 3, 1, Team.BLUE_TEAM)

  status.triggerProtect(1000)
  status.triggerProtect(3000)
  assert.equal(status.protectCooldown, 3000, "extended")

  status.triggerProtect(500)
  assert.equal(status.protectCooldown, 3000, "not shortened")
  assert.equal(status.protect, true)
})

test("a burn that does not come from a unit, as the one of embers, deals its damage (4cb9de3dc)", () => {
  const battle = createTestBattle()
  const origin = battle.spawn(Pkm.MAGIKARP, 0, 1, Team.RED_TEAM)
  const { intervalSeconds, maxHpDamagePercent } = StatusConfigs.BURN

  for (const [x, burnOrigin] of [origin, null].entries()) {
    const unit = battle.spawn(Pkm.SNORLAX, x + 2, 1, Team.BLUE_TEAM)

    unit.status.triggerBurn(5000, unit, burnOrigin)
    unit.status.updateBurn(intervalSeconds * 1000, unit, battle.board)

    assert.equal(
      unit.maxHP - unit.hp,
      Math.round((unit.maxHP * maxHpDamagePercent) / 100),
      `burnt by ${burnOrigin?.name ?? "the board"}`
    )
  }
})
