import assert from "node:assert/strict"
import test from "node:test"
import { getAvailableEmotions } from "../models/precomputed/precomputed-emotions"
import { Emotion } from "../types"
import { Pkm, PkmIndex } from "../types/enum/Pokemon"
import {
  getAvatarSrc,
  getPokemonCustomFromAvatar,
  getPortraitSrc
} from "./avatar"

test("an avatar whose Pokémon is no longer in the game still shows a Pokémon (840370618)", () => {
  for (const [avatar, known] of [
    ["0025/Happy", true], // Pikachu
    ["9999/Happy", false]
  ] as const) {
    const { name, emotion } = getPokemonCustomFromAvatar(avatar)

    assert.ok(Object.values(Pkm).includes(name), avatar)
    assert.equal(name === Pkm.PIKACHU, known, avatar)
    assert.equal(emotion, Emotion.HAPPY, avatar)
    assert.ok(getAvailableEmotions(PkmIndex[name], false).length > 0, avatar)
  }
  const missing = PkmIndex["NOT_A_POKEMON" as Pkm]
  for (const shiny of [false, true]) {
    assert.deepEqual(getAvailableEmotions(missing, shiny), [])
  }
})

test("a Flabébé or Floette color has the portrait of the base form, whichever function builds the path (b03aa4b54)", () => {
  for (const [form, base] of [
    [Pkm.FLABEBE_YELLOW, Pkm.FLABEBE],
    [Pkm.FLOETTE_BLUE, Pkm.FLOETTE]
  ]) {
    const src = getPortraitSrc(PkmIndex[base], false, Emotion.HAPPY)

    assert.equal(getPortraitSrc(PkmIndex[form], false, Emotion.HAPPY), src)
    // the avatar of a player, as saved
    assert.equal(getAvatarSrc(`${PkmIndex[form]}/${Emotion.HAPPY}`), src)
  }
})

test("a shiny Flabébé or Floette color has the shiny portrait of the base form", () => {
  for (const [form, base] of [
    [Pkm.FLABEBE_YELLOW, Pkm.FLABEBE],
    [Pkm.FLOETTE_BLUE, Pkm.FLOETTE]
  ]) {
    const src = getPortraitSrc(PkmIndex[base], true, Emotion.HAPPY)

    assert.match(src, /\/0000\/0001\/Happy\.png$/)
    assert.equal(getPortraitSrc(PkmIndex[form], true, Emotion.HAPPY), src)
  }
})
