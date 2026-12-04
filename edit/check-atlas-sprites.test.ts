import assert from "node:assert/strict"
import test from "node:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { findAtlasEntriesWithoutSprites } from "../gen/check-atlas-sprites"

test("finds stale atlas packs and animations", () => {
  const assetsRoot = mkdtempSync(join(tmpdir(), "pac-atlas-sprites-test-"))
  try {
    const activeAnimation = join(assetsRoot, "abilities{tps}", "CURRENT")
    mkdirSync(activeAnimation, { recursive: true })
    writeFileSync(join(activeAnimation, "000.png"), "")
    const staticSpritePack = join(assetsRoot, "item{tps}")
    mkdirSync(staticSpritePack)
    writeFileSync(join(staticSpritePack, "ICON.png"), "")

    const missingEntries = findAtlasEntriesWithoutSprites(
      {
        packs: {
          item: {},
          abilities: {
            anims: {
              CURRENT: {},
              REMOVED: {}
            }
          },
          removed: {
            anims: {
              ANIMATION: {}
            }
          }
        }
      },
      assetsRoot
    )

    assert.deepEqual(missingEntries, ["abilities/REMOVED", "removed"])
  } finally {
    rmSync(assetsRoot, { recursive: true, force: true })
  }
})
