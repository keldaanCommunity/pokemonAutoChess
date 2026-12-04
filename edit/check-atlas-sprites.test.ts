import assert from "node:assert/strict"
import test from "node:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import {
  findAtlasEntriesWithoutSprites,
  removeAtlasEntries
} from "../gen/check-atlas-sprites"

test("finds stale atlas packs and animations", () => {
  const assetsRoot = mkdtempSync(join(tmpdir(), "pac-atlas-sprites-test-"))
  try {
    const activeAnimation = join(assetsRoot, "abilities{tps}", "CURRENT")
    mkdirSync(activeAnimation, { recursive: true })
    writeFileSync(join(activeAnimation, "000.png"), "")
    const staticSpritePack = join(assetsRoot, "item{tps}")
    mkdirSync(staticSpritePack)
    writeFileSync(join(staticSpritePack, "ICON.png"), "")
    const staticAnimationPack = join(assetsRoot, "status{tps}")
    mkdirSync(staticAnimationPack)
    writeFileSync(join(staticAnimationPack, "ICON.png"), "")

    const atlas = {
      packs: {
        item: {},
        abilities: {
          anims: {
            CURRENT: {},
            REMOVED: {}
          }
        },
        status: {
          anims: {
            REMOVED: {}
          }
        },
        removed: {
          anims: {
            ANIMATION: {}
          }
        }
      }
    }
    const missingEntries = findAtlasEntriesWithoutSprites(atlas, assetsRoot)

    assert.deepEqual(missingEntries, [
      { packPath: "abilities", animName: "REMOVED" },
      { packPath: "status", animName: "REMOVED" },
      { packPath: "removed" }
    ])
    removeAtlasEntries(atlas, missingEntries)
    assert.deepEqual(atlas.packs, {
      item: {},
      abilities: { anims: { CURRENT: {} } },
      status: {}
    })
  } finally {
    rmSync(assetsRoot, { recursive: true, force: true })
  }
})
