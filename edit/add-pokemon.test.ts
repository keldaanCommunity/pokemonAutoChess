import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { Jimp } from "jimp"
import { minifySheet, SpriteSheetProcessor } from "./add-pokemon"

async function inTemporaryWorkingDirectory(
  callback: (directory: string) => Promise<void>
) {
  const previousDirectory = process.cwd()
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "add-pokemon-test-"))
  process.chdir(directory)

  try {
    await callback(directory)
  } finally {
    process.chdir(previousDirectory)
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

test("splits SpriteCollab animation frames and records timing metadata", async () => {
  await inTemporaryWorkingDirectory(async (directory) => {
    const spriteCollabPath = path.join(directory, "sprite-collab")
    const variants = ["0001", path.join("0001", "0000", "0001")]
    const actions = [
      "Idle",
      "Walk",
      "Sleep",
      "Eat",
      "Hop",
      "Hurt",
      "Attack",
      "Shoot",
      "Pose"
    ]
    const xml = `<AnimData>
      <ShadowSize>2</ShadowSize>
      <Anims>
        ${actions
          .map(
            (action, index) => `<Anim>
              <Name>${action}</Name>
              <Index>${index}</Index>
              <FrameWidth>2</FrameWidth>
              <FrameHeight>2</FrameHeight>
              ${action === "Attack" ? "<HitFrame>1</HitFrame>" : ""}
              <Durations>${action === "Attack" ? "<Duration>3</Duration><Duration>5</Duration>" : "<Duration>1</Duration>"}</Durations>
            </Anim>`
          )
          .join("")}
      </Anims>
    </AnimData>`

    for (const variant of variants) {
      const spriteDirectory = path.join(spriteCollabPath, "sprite", variant)
      fs.mkdirSync(spriteDirectory, { recursive: true })
      fs.writeFileSync(path.join(spriteDirectory, "AnimData.xml"), xml)

      for (const action of actions) {
        for (const type of ["Anim", "Shadow"]) {
          const image = new Jimp({ width: 4, height: 2 })
          if (action === "Attack" && type === "Anim") {
            for (let y = 0; y < 2; y++) {
              for (let x = 0; x < 2; x++) {
                image.bitmap.data.set([255, 0, 0, 255], (y * 4 + x) * 4)
                image.bitmap.data.set([0, 255, 0, 255], (y * 4 + x + 2) * 4)
              }
            }
          }
          await image.write(path.join(spriteDirectory, `${action}-${type}.png`))
        }
      }
    }

    fs.mkdirSync("sheets")
    const processor = new SpriteSheetProcessor()
    await processor.splitIndex(spriteCollabPath, "0001")
    processor.saveDurationsFile()
    processor.saveDelaysFile()

    const firstFramePath = path.join(
      "split",
      "0001",
      "Normal",
      "Attack",
      "Anim",
      "0",
      "0000.png"
    )
    const secondFramePath = path.join(
      "split",
      "0001",
      "Normal",
      "Attack",
      "Anim",
      "0",
      "0001.png"
    )
    const firstFrame = await Jimp.read(firstFramePath)
    const secondFrame = await Jimp.read(secondFramePath)

    assert.deepEqual(
      Array.from(firstFrame.bitmap.data.slice(0, 4)),
      [255, 0, 0, 255]
    )
    assert.deepEqual(
      Array.from(secondFrame.bitmap.data.slice(0, 4)),
      [0, 255, 0, 255]
    )
    assert.deepEqual(
      JSON.parse(fs.readFileSync("sheets/durations.json", "utf8"))[
        "0001/Normal/Attack/Anim"
      ],
      [3, 5]
    )
    assert.deepEqual(
      JSON.parse(fs.readFileSync("sheets/delays.json", "utf8"))["0001"],
      { d: 3, t: 8 }
    )
    assert.equal(
      processor.isFreshAnimationFrame("0001", "Normal/Attack/Anim/0/0001"),
      true
    )
    assert.equal(
      processor.isFreshAnimationFrame("0001", "Normal/Attack/Anim/0/0002"),
      false
    )
  })
})

test("minifies packed sheet metadata without changing its frames", async () => {
  await inTemporaryWorkingDirectory(async () => {
    fs.mkdirSync("sheets")
    fs.writeFileSync(
      "sheets/0001.json",
      JSON.stringify({
        frames: { "Attack/Anim/0/0000": { frame: { x: 0, y: 0 } } },
        meta: { app: "TexturePacker" }
      })
    )

    minifySheet("0001")

    assert.deepEqual(JSON.parse(fs.readFileSync("sheets/0001.json", "utf8")), {
      frames: { "Attack/Anim/0/0000": { frame: { x: 0, y: 0 } } }
    })
  })
})
