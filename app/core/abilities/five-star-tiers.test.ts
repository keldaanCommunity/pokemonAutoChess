import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import PokemonFactory from "../../models/pokemon-factory"
import { Ability } from "../../types/enum/Ability"
import { TMPerAbility } from "../../types/enum/Item"
import { Pkm } from "../../types/enum/Pokemon"
import { AbilityStrategies } from "./abilities"

/**
 * Abilities scale with a table indexed by the caster's stars:
 * `[a, b, c, d][pokemon.stars - 1] ?? d`. A 5 star caster reads the 5th
 * value, or the fallback after `??` when the table only has 4.
 *
 * These checks read the source of each ability's `process` method (helper
 * functions it calls are not read).
 */

// [values](whatever).stars - 1] and what follows, in the transpiled source
const STAR_TABLE = /\[([^\][]*)\]\[\w+\.stars\s*-\s*1\](\s*\?\?)?/g

function starTables(ability: Ability) {
  const source = AbilityStrategies[ability].process.toString()
  return [...source.matchAll(STAR_TABLE)].map((match) => ({
    table: `[${match[1]}]`,
    size: match[1].split(",").length,
    hasFallback: match[2] !== undefined
  }))
}

test("a star table without a ?? fallback has a 5th value, or a 5 star caster gets undefined (b8a7b240c)", () => {
  const tables = Object.values(Ability).flatMap(starTables)
  assert.ok(tables.length > 500, `${tables.length} star tables found`)

  const broken = Object.values(Ability).flatMap((ability) =>
    starTables(ability)
      .filter(({ size, hasFallback }) => size < 5 && !hasFallback)
      .map(({ table }) => `${ability} ${table}`)
  )
  assert.deepEqual(broken, [])
})

/**
 * Mega abilities and TMs got a real 5th tier in 7.0 (150d5fd02); Roar and
 * Teleport were forgotten (b8a7b240c).
 */
test("TMs and mega abilities have a 5th tier in every star table (b8a7b240c)", () => {
  const megaAbilities = Object.values(Pkm)
    .filter((pkm) => pkm.startsWith("MEGA_"))
    .map((pkm) => PokemonFactory.createPokemonFromName(pkm).skill)
  const abilities = new Set([...TMPerAbility.keys(), ...megaAbilities])

  const missing = [...abilities].flatMap((ability) =>
    starTables(ability)
      .filter(({ size }) => size < 5)
      .map(({ table }) => `${ability} ${table}`)
  )
  assert.deepEqual(missing, [])
})

// [values][whatever.stars - 1] ?? fallback, in the TypeScript source
const FALLBACK =
  /\[([^\][]*)\]\[\s*[\w.]+\.stars\s*-\s*1\s*\]\s*\?\?\s*([\w.-]+)/g

/**
 * Read in every source file of the simulation, not only in ability
 * `process` methods: Blue Flare, Hypnosis and Fell Stinger gave a 5 star
 * caster less than a 4 star one.
 */
test("the ?? fallback of a star table is its last value", () => {
  const core = join(__dirname, "..")
  const sources = (readdirSync(core, { recursive: true }) as string[]).filter(
    (file) => file.endsWith(".ts") && !file.endsWith(".test.ts")
  )
  const wrong = sources.flatMap((file) =>
    [...readFileSync(join(core, file), "utf8").matchAll(FALLBACK)]
      .filter(([, values, fallback]) => {
        const last = values
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean)
          .at(-1)
        return last !== fallback
      })
      .map(([table]) => `${file} ${table.replace(/\s+/g, " ")}`)
  )
  assert.deepEqual(wrong, [])
})
