import assert from "node:assert/strict"
import { test } from "node:test"
import { assertNoProblems } from "../test-report"
import { Pkm } from "../types/enum/Pokemon"
import { getCategory, POWER_SCORE_BY_CATEGORY } from "./bot-logic"

test("every Pokemon has a power score in the bot builder, such as the tier 2 unique duos (775be4568)", () => {
  const pokemons = Object.values(Pkm)
  assert.ok(pokemons.length > 1000)

  const missing = pokemons
    .filter((pkm) => !(getCategory(pkm) in POWER_SCORE_BY_CATEGORY))
    .map((pkm) => `${pkm}: ${getCategory(pkm)}`)

  assertNoProblems(missing, {
    what: "Pokemon whose category has no power score",
    why: "They count for 1 in the score of a bot, whatever their strength (UNIQUE T2 DUO, 775be4568).",
    fix: "add the category to POWER_SCORE_BY_CATEGORY, in app/core/bot-logic.ts."
  })
})
