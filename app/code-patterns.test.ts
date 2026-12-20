import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { test } from "node:test"

/**
 * Patterns of code that caused bugs more than once. These checks read the
 * TypeScript sources of the game (the server and the client, not the build).
 */

const APP = __dirname

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      return ["dist", "node_modules"].includes(entry.name)
        ? []
        : sourceFiles(path)
    }
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".test.ts")
      ? [path]
      : []
  })
}

const sources = sourceFiles(APP).map((path) => ({
  file: relative(APP, path).replaceAll("\\", "/"),
  source: readFileSync(path, "utf8")
}))

function lineOf(source: string, index: number) {
  return source.slice(0, index).split("\n").length
}

/** The expression written just before `end`: `cell.value`, `units[i]!`... */
function expressionBefore(source: string, end: number) {
  let start = end
  let depth = 0
  while (start > 0) {
    const char = source[start - 1]
    if (char === ")" || char === "]") depth++
    else if (char === "(" || char === "[") {
      if (depth === 0) break
      depth--
    } else if (depth === 0 && !/[\w.!?$]/.test(char)) break
    start--
  }
  return source.slice(start, end)
}

/** The arguments of the call whose opening parenthesis is before `start`. */
function callArguments(source: string, start: number) {
  const args: string[] = []
  let depth = 0
  let current = ""
  for (const char of source.slice(start)) {
    if (depth === 0 && (char === "," || char === ")")) {
      args.push(current.trim())
      if (char === ")") break
      current = ""
      continue
    }
    if ("([{".includes(char)) depth++
    if (")]}".includes(char)) depth--
    current += char
  }
  return args.filter((arg) => arg !== "")
}

/** `pokemon!`, `pokemon as PokemonEntity` and `pokemon` are the same unit */
const sameExpression = (a: string, b: string) => {
  const normalize = (expression: string) =>
    expression
      .replace(/\s+as\s+[\w.]+/g, "")
      .replace(/[\s!?]/g, "")
      .replace(/^\((.*)\)$/, "$1")
  return normalize(a) === normalize(b)
}

test("a status is triggered on the unit that receives it", () => {
  // e.g. Icicle Missile (883d1ea9c) froze the main target once per unit hit:
  // entityHit.status.triggerFreeze(2000, tg, pokemon)
  const status = readFileSync(
    join(APP, "models/colyseus-models/status.ts"),
    "utf8"
  )
  // trigger method -> position of the parameter of the unit receiving it
  const receiverParameter = new Map<string, number>()
  for (const [, method, parameters] of status.matchAll(
    /^\s+(trigger\w+)\(([^)]*)\)/gm
  )) {
    const names = parameters
      .split(",")
      .map((parameter) => parameter.trim().split(/[\s:=?]/)[0])
    const index = names.findIndex((name) => /^(pkm|pokemon)$/.test(name))
    if (index !== -1) receiverParameter.set(method, index)
  }
  assert.ok(receiverParameter.has("triggerBurn"), "triggerBurn not found")

  const wrongUnits = sources.flatMap(({ file, source }) =>
    [...source.matchAll(/\.status\.(trigger\w+)\(/g)].flatMap((match) => {
      const index = receiverParameter.get(match[1])
      if (index === undefined) return []
      const receiver = expressionBefore(source, match.index)
      const unit = callArguments(source, match.index + match[0].length)[index]
      return unit !== undefined && sameExpression(receiver, unit)
        ? []
        : [
            `${file}:${lineOf(source, match.index)} ${receiver}.status.${match[1]}(…, ${unit}, …)`
          ]
    })
  )
  assert.deepEqual(wrongUnits, [])
})

test("a table of star tiers is read at stars - 1", () => {
  // Foul Play (343b66233): ([2, 4, 6, 12][pokemon.stars] ?? 12) * target.atk
  const STARS_AS_INDEX = /\]\s*\[\s*[\w.!?]+\.stars\s*\]/g
  const offByOne = sources.flatMap(({ file, source }) =>
    [...source.matchAll(STARS_AS_INDEX)].map(
      (match) => `${file}:${lineOf(source, match.index)}`
    )
  )
  assert.deepEqual(offByOne, [])
})

test("a ?? fallback is put in parentheses before an operator", () => {
  // Mind Blown (a29430d5b): [3, 4, 5, 8][pokemon.stars - 1] ?? 8 * (1 + ap / 100)
  // only multiplied the fallback, so AP did nothing below 5 stars
  const OPERATOR_AFTER_FALLBACK = /\?\?\s*-?\d*\.?\d+\s*(?:[*+%-]|\/(?![/*]))/g
  const unparenthesized = sources.flatMap(({ file, source }) =>
    [...source.matchAll(OPERATOR_AFTER_FALLBACK)].map(
      (match) => `${file}:${lineOf(source, match.index)} ${match[0]}`
    )
  )
  assert.deepEqual(unparenthesized, [])
})
