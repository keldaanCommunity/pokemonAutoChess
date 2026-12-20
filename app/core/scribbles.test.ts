import assert from "node:assert/strict"
import { test } from "node:test"
import PokemonFactory from "../models/pokemon-factory"
import { Emotion } from "../types/enum/Emotion"
import { Pkm, PkmIndex } from "../types/enum/Pokemon"
import { spawnDIAYAvatar } from "./scribbles"
import { createTestGameState, createTestPlayer } from "./test-helpers"

test("Do It All Yourself rates a HATCH avatar by its own star tier", () => {
  // the tier was read at [avatar.stars] instead of [avatar.stars - 1]:
  // a 1 star avatar was rated as a 2 star one, and lost HP, attack and AP
  for (const [pkm, powerScore] of [
    [Pkm.TURTWIG, 5],
    [Pkm.GROTLE, 6],
    [Pkm.TORTERRA, 7]
  ] as const) {
    const player = createTestPlayer(createTestGameState(), "player")
    player.avatar = `${PkmIndex[pkm]}/${Emotion.NORMAL}`
    const avatar = spawnDIAYAvatar(player)
    const base = PokemonFactory.createPokemonFromName(pkm)

    assert.equal(avatar.name, pkm)
    assert.equal(avatar.maxHP, base.maxHP + 150 - 30 * powerScore, pkm)
    assert.equal(avatar.ap, base.ap - (powerScore - 5) * 10, pkm)
  }
})
