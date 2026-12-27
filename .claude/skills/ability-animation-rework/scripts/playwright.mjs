import { execSync } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"
import { createRequire } from "node:module"
import { homedir } from "node:os"
import { join } from "node:path"

/** Playwright is not a dependency of the game: use a global install, the MCP's copy or npx's cache. */
export function loadPlaywright() {
  const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim()
  const npxCaches = [
    join(process.env.LOCALAPPDATA ?? homedir(), "npm-cache", "_npx"),
    join(homedir(), ".npm", "_npx")
  ].filter(existsSync)
  const candidates = [
    join(globalRoot, "playwright"),
    join(globalRoot, "@playwright", "mcp", "node_modules", "playwright"),
    ...npxCaches.flatMap((cache) =>
      readdirSync(cache).map((dir) =>
        join(cache, dir, "node_modules", "playwright")
      )
    )
  ]
  const found = candidates.find(existsSync)
  if (!found) {
    throw new Error("Playwright not found: run `npm i -g playwright`.")
  }
  return createRequire(import.meta.url)(found)
}
