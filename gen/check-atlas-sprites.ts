import { readdirSync, readFileSync } from "fs"
import { dirname, join, relative, resolve } from "path"

type AtlasPack = {
  anims?: Record<string, unknown>
}

type AtlasIndex = {
  packs: Record<string, AtlasPack>
}

export function findAtlasEntriesWithoutSprites(
  atlas: AtlasIndex,
  assetsRoot: string
): string[] {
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

  const missingEntries: string[] = []
  for (const [packPath, pack] of Object.entries(atlas.packs)) {
    if (!packsWithSprites.has(packPath)) {
      missingEntries.push(packPath)
      continue
    }

    for (const animName of Object.keys(pack.anims ?? {})) {
      if (!animationsWithSprites.has(`${packPath}/${animName}`)) {
        missingEntries.push(`${packPath}/${animName}`)
      }
    }
  }

  return missingEntries
}

function main() {
  const assetsRoot = resolve(__dirname, "../app/public/src/assets")
  const atlasPath = join(assetsRoot, "atlas.json")
  const atlas = JSON.parse(readFileSync(atlasPath, "utf8")) as AtlasIndex
  const missingEntries = findAtlasEntriesWithoutSprites(atlas, assetsRoot)

  if (missingEntries.length > 0) {
    console.error("Atlas entries with no sprites:")
    for (const entry of missingEntries) console.error(`  ${entry}`)
    process.exitCode = 1
    return
  }

  console.log("All atlas entries have matching sprites.")
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) main()
