import assert from "node:assert/strict"
import { test } from "node:test"
import { ExpTable } from "../../config"
import { AtlasNodeEffects } from "../../core/atlas"
import { createTestPlayer, createTestRoom } from "../../core/test-helpers"

test("the experience left when reaching the max level is not kept for Awakening's level 10 (a9a2898fb)", () => {
  const { room, state } = createTestRoom()
  const player = createTestPlayer(state, "player")
  const xp = player.experienceManager
  xp.level = 8
  xp.expNeeded = ExpTable[8]
  xp.experience = ExpTable[8] - 4

  xp.addExperience(4 + 20) // reaches level 9, the max: 20 XP too many

  assert.equal(xp.level, 9)
  assert.equal(xp.experience, 0)

  AtlasNodeEffects.awakening?.(player, room) // max level is now 10
  xp.addExperience(4)

  assert.equal(xp.level, 9)
  assert.equal(xp.experience, 4)
})
