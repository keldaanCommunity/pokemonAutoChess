import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { assertNoProblems } from "../../test-report"
import type { Ability } from "../../types/enum/Ability"
import { AbilityStrategies } from "./abilities"

/**
 * The English description of an ability gives the value of each star tier in
 * brackets: `dealing [15,30,60,100,150,SP] TRUE`. The code holds the same
 * values in a table indexed by the caster's stars:
 * `[15, 30, 60, 100, 150][pokemon.stars - 1]`.
 *
 * These checks read the TypeScript sources: the file of the ability's class
 * (and of its parent classes), and the simulation files that compute the
 * effects the ability triggers (`EffectEnum.LOCK_ON`, `status.reflect`...).
 */

const CORE = join(__dirname, "..")
const read = (file: string) => readFileSync(join(CORE, file), "utf8")

const descriptions: Record<string, string> = JSON.parse(
  read("../public/dist/client/locales/en/translation.json")
).ability_description

/** Description arrays the code does not hold as a table, and why. */
const NOT_A_TABLE: Record<string, string> = {
  "CRUSH_GRIP [65,125,250,500,SP]":
    "the maximum damage, sum of the base and scaling tables"
}

/** Units between a description and the code: s and ms, % and ratio... */
const UNITS = [1, 1000, 0.001, 100, 0.01, 10, 0.1].flatMap((unit) => [
  unit,
  -unit // a reduction is described positive
])

const NUMBER = String.raw`-?(?:\d+\.?\d*|\.\d+)`
// a table of numbers, and its [x.stars - 1] ?? fallback if it has one
const TABLE = new RegExp(
  String.raw`\[\s*(${NUMBER}(?:\s*,\s*${NUMBER})+)\s*,?\s*\]` +
    String.raw`(?:\s*\[\s*[\w.]+\.stars\s*-\s*1\s*\]\s*\?\?\s*(${NUMBER}))?`,
  "g"
)

type Table = { values: number[]; linesBefore: string }

/** The tables of a source, the fallback being the value at 5 stars. */
function tables(source: string): Table[] {
  return [...source.matchAll(TABLE)].map((match) => {
    const values = match[1].split(",").map(Number)
    if (match[2] !== undefined && values.length < 5) {
      values.push(Number(match[2]))
    }
    const linesBefore = source.slice(0, match.index).split("\n").slice(-20)
    return { values, linesBefore: linesBefore.join("\n") }
  })
}

/**
 * The table has the values of the description; the tiers the description
 * does not show (a 5th one) have the value of its last tier.
 */
function describes(description: number[], table: number[]) {
  return (
    table.length >= description.length &&
    UNITS.some((unit) =>
      table.every((value, i) => {
        const tier = description[Math.min(i, description.length - 1)]
        return Math.abs(tier * unit - value) < 1e-9
      })
    )
  )
}

// class name -> its file and parent class
const classes = new Map<string, { file: string; parent: string }>()
for (const file of readdirSync(__dirname)) {
  if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue
  const source = read(join("abilities", file))
  for (const [, name, parent] of source.matchAll(
    /class (\w+) extends (\w+)/g
  )) {
    classes.set(name, { file: join("abilities", file), parent })
  }
}

/** The source of the class of each ability, with its parent classes. */
const abilitySources = new Map<string, string>()
for (const [, ability, className] of read("abilities/abilities.ts").matchAll(
  /\[Ability\.(\w+)\]: new (\w+)\(/g
)) {
  const files: string[] = []
  for (let c = classes.get(className); c; c = classes.get(c.parent)) {
    files.push(c.file)
  }
  abilitySources.set(ability, files.map(read).join("\n"))
}

const simulationTables = readdirSync(CORE)
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
  .flatMap((file) => tables(read(file)))

/** Simulation tables written after a mention of an effect of the ability. */
function effectTables(abilitySource: string) {
  const mentions = [
    ...[...abilitySource.matchAll(/EffectEnum\.(\w+)/g)].map(
      ([, effect]) => String.raw`EffectEnum\.${effect}\b`
    ),
    ...[...abilitySource.matchAll(/status\.trigger(\w+)/g)].map(
      ([, status]) =>
        String.raw`status\.${status[0].toLowerCase()}${status.slice(1)}\b`
    )
  ]
  if (mentions.length === 0) return []
  const mention = new RegExp(mentions.join("|"))
  return simulationTables.filter((table) => mention.test(table.linesBefore))
}

/** [1,2,3] described, `pokemon.stars` used as is in the code */
const isStarCount = (description: number[], source: string) =>
  description.every((value, i) => value === i + 1) &&
  /\.stars\b(?!\s*-\s*1\s*\])/.test(source)

test("the tier values of the English ability descriptions are those of the code", () => {
  const undescribed = Object.entries(descriptions).flatMap(
    ([ability, description]) => {
      const source = abilitySources.get(ability)
      if (source === undefined) return [`${ability}: no ability strategy`]
      const candidates = [...tables(source), ...effectTables(source)]

      return [...description.matchAll(/\[([^\]]*)\]/g)]
        .map(([text, tokens]) => ({
          text,
          tiers: tokens
            .split(",")
            .map((token) => token.trim())
            .filter((token) => /^-?\d*\.?\d+$/.test(token))
            .map(Number)
        }))
        .filter(({ tiers }) => tiers.length >= 2)
        .filter(
          ({ text, tiers }) =>
            !NOT_A_TABLE[`${ability} ${text}`] &&
            !isStarCount(tiers, source) &&
            !candidates.some((table) => describes(tiers, table.values))
        )
        .map(({ text }) => `${ability} ${text}`)
    }
  )
  assertNoProblems(undescribed, {
    what: "values of the English ability descriptions that no table of the code holds",
    why: "Players then read values that the ability does not use.",
    fix: "give the same values in the description (app/public/dist/client/locales/en/translation.json) and in the code. If a value is not a table in the code, say why in NOT_A_TABLE, in this test."
  })
})

test("the abilities that can crit by default are those described so (e7d52bf20, 33ab53157, ee59f3bd7)", () => {
  // the whole ability: not "the first hit can crit by default" (Twineedle),
  // which the ability rolls itself
  const CRITS_BY_DEFAULT = /(?:^|\. )(?:Can crit by default|Always deals? )/
  const abilities = Object.entries(descriptions).map(
    ([ability, description]) => ({
      ability,
      described: CRITS_BY_DEFAULT.test(description),
      canCrit: AbilityStrategies[ability as Ability]?.canCritByDefault ?? false
    })
  )
  const nbDescribed = abilities.filter(({ described }) => described).length
  assert.ok(nbDescribed >= 10, `${nbDescribed} abilities found`)

  const different = abilities
    .filter(({ described, canCrit }) => described !== canCrit)
    .map(({ ability, canCrit }) =>
      canCrit
        ? `${ability}: can crit by default, but its description does not say so`
        : `${ability}: described as able to crit by default, but cannot`
    )
  assertNoProblems(different, {
    what: "abilities whose description and code differ on critical hits by default",
    why: "Without `canCritByDefault`, an ability only crits with an item such as Reaper Cloth. Ceaseless Edge did not crit (e7d52bf20), and Never-Ending Nightmare did without saying it.",
    fix: "set or remove `canCritByDefault = true` in the class of the ability, or change its description."
  })
})
