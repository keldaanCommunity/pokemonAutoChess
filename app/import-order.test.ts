import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { readdirSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { pathToFileURL } from "node:url"
import { assertNoProblems } from "./test-report"

const ROOT = join(__dirname, "..")

/**
 * Loads a module before any other one, in a new process: in this one, the
 * modules are already loaded. Returns the error, if any.
 */
function loadFirst(file: string) {
  const url = pathToFileURL(join(ROOT, file)).href
  const script = `import(${JSON.stringify(url)}).then(
    () => process.exit(0),
    (error) => {
      console.error(error.message)
      process.exit(1)
    }
  )`
  return new Promise<string | null>((resolve) => {
    execFile(
      process.execPath,
      ["--import", "tsx", "-e", script],
      { cwd: ROOT },
      (error, _stdout, stderr) => resolve(error && (stderr || error.message))
    )
  })
}

test("the effects, and the modules that use them, can be loaded in any order", async () => {
  const effects = readdirSync(join(ROOT, "app/core/effects"))
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => `app/core/effects/${name}`)
  assert.ok(effects.length >= 7)
  const errors = await Promise.all(
    [
      ...effects,
      "app/core/simulation.ts",
      "app/rooms/commands/game-commands.ts"
    ].map(async (file) => ({ file, error: await loadFirst(file) }))
  )

  assertNoProblems(
    errors
      .filter(({ error }) => error)
      .map(({ file, error }) => `${file}: ${error!.trim()}`),
    {
      what: "modules that crash when they are the first one loaded",
      why: "Two files import each other, and one reads a constant of the other as soon as it is loaded: the game works or crashes depending on the order of the imports, and some test files cannot be run alone.",
      fix: "move what both files need to a third one, that imports neither, as app/core/effects/cooking.ts."
    }
  )
})
