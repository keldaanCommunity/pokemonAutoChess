import { readdirSync, readFileSync, writeFileSync } from "fs"
import { dirname, join, relative, resolve } from "path"
import { createInterface } from "readline"

type AtlasPack = {
  anims?: Record<string, unknown>
}

type AtlasIndex = {
  packs: Record<string, AtlasPack>
}

type StaleAtlasEntry = {
  packPath: string
  animName?: string
}

export function findAtlasEntriesWithoutSprites(
  atlas: AtlasIndex,
  assetsRoot: string
): StaleAtlasEntry[] {
  const packsWithSprites = new Set<string>()
  const animationsWithSprites = new Set<string>()

  function walk(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const filePath = join(directory, entry.name)
      if (entry.isDirectory()) {
        walk(filePath)
        continue
      }

      if (!entry.name.endsWith(".png")) continue

      const relativeDirectory = relative(assetsRoot, dirname(filePath)).replace(
        /\\/g,
        "/"
      )
      const markerIndex = relativeDirectory.indexOf("{tps}")
      if (markerIndex === -1) continue

      const markerEnd = relativeDirectory.indexOf("/", markerIndex)
      const packPath =
        relativeDirectory.slice(0, markerIndex) +
        relativeDirectory.slice(
          markerIndex + "{tps}".length,
          markerEnd === -1 ? undefined : markerEnd
        )
      packsWithSprites.add(packPath)

      if (!/^\d\d\d\.png$/.test(entry.name)) continue

      const animName =
        markerEnd === -1
          ? packPath.split("/").pop()!
          : relativeDirectory.slice(markerEnd + 1)
      animationsWithSprites.add(`${packPath}/${animName}`)
    }
  }

  walk(assetsRoot)

  const missingEntries: StaleAtlasEntry[] = []
  for (const [packPath, pack] of Object.entries(atlas.packs)) {
    if (!packsWithSprites.has(packPath)) {
      missingEntries.push({ packPath })
      continue
    }

    for (const animName of Object.keys(pack.anims ?? {})) {
      if (!animationsWithSprites.has(`${packPath}/${animName}`)) {
        missingEntries.push({ packPath, animName })
      }
    }
  }

  return missingEntries
}

export function removeAtlasEntries(
  atlas: AtlasIndex,
  entries: StaleAtlasEntry[]
) {
  for (const { packPath, animName } of entries) {
    if (animName === undefined) {
      delete atlas.packs[packPath]
      continue
    }

    const pack = atlas.packs[packPath]
    if (!pack?.anims) continue

    delete pack.anims[animName]
    if (Object.keys(pack.anims).length === 0) delete pack.anims
  }
}

function askToDelete(entries: StaleAtlasEntry[]): Promise<boolean> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      "Cannot confirm in non-interactive mode; atlas.json was not modified."
    )
    return Promise.resolve(false)
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(
      `Delete these ${entries.length} stale atlas entr${entries.length === 1 ? "y" : "ies"}? [y/N] `,
      (answer) => {
        rl.close()
        resolve(/^y(es)?$/i.test(answer.trim()))
      }
    )
  })
}

async function main() {
  const assetsRoot = resolve(__dirname, "../app/public/src/assets")
  const atlasPath = join(assetsRoot, "atlas.json")
  const atlas = JSON.parse(readFileSync(atlasPath, "utf8")) as AtlasIndex
  const missingEntries = findAtlasEntriesWithoutSprites(atlas, assetsRoot)

  if (missingEntries.length > 0) {
    console.error("Atlas entries with no sprites:")
    for (const { packPath, animName } of missingEntries) {
      console.error(
        `  ${packPath}${animName === undefined ? "" : `/${animName}`}`
      )
    }

    if (!(await askToDelete(missingEntries))) {
      console.error("Atlas entries were kept; assetpack cancelled.")
      process.exitCode = 1
      return
    }

    removeAtlasEntries(atlas, missingEntries)
    writeFileSync(atlasPath, `${JSON.stringify(atlas, null, 2)}\n`)
    console.log("Removed stale entries from atlas.json.")
    return
  }

  console.log("All atlas entries have matching sprites.")
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) main()
