import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { Jimp } from "jimp"
import { SpriteSheetProcessor } from "../../../../edit/add-pokemon"
import {
  findBodyPoint,
  spriteVariantPath,
  writeBodyOffsets
} from "../../../../edit/sprite-offsets"
import { logger } from "../../../utils/logger"
import { getBodyOffset, getPokemonBodyOffset } from "./pokemon-body-offsets"

test("body markers include opaque combined colors, but not transparent green", () => {
  const image = new Jimp({ width: 4, height: 2 })
  image.setPixelColor(0x00ff0000, 0, 0)
  image.setPixelColor(0xffff00ff, 2, 1)
  assert.deepEqual(findBodyPoint(image.bitmap, 2, 0, 2, 2), [0, 1])
  assert.throws(() => findBodyPoint(image.bitmap, 0, 0, 2, 2), /missing/)
  image.setPixelColor(0xffffffff, 3, 0)
  assert.throws(() => findBodyPoint(image.bitmap, 2, 0, 2, 2), /multiple/)
})

test("atlas extraction resolves copies and preserves direction and frame indices", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokemon-offsets-"))
  try {
    const spriteDir = path.join(dir, "sprite", "0643")
    fs.mkdirSync(spriteDir, { recursive: true })
    fs.writeFileSync(
      path.join(spriteDir, "AnimData.xml"),
      "<AnimData><Anims><Anim><Name>Idle</Name><FrameWidth>2</FrameWidth><FrameHeight>2</FrameHeight></Anim><Anim><Name>Copy</Name><CopyOf>Idle</CopyOf></Anim></Anims></AnimData>"
    )
    const image = new Jimp({ width: 4, height: 4 })
    image.setPixelColor(0x00ff00ff, 1, 0)
    image.setPixelColor(0xffff00ff, 2, 1)
    image.setPixelColor(0xffffffff, 0, 3)
    image.setPixelColor(0x00ffffff, 3, 2)
    const imagePath: `${string}.png` = `${path.join(spriteDir, "Idle-Offsets")}.png`
    await image.write(imagePath)
    fs.appendFileSync(imagePath, Buffer.from([0]))
    const anim = new Jimp({ width: 4, height: 4, color: 0xffffffff })
    await anim.write(`${path.join(spriteDir, "Idle-Anim")}.png`)
    const frame = (direction: number, index: number) => ({
      filename: `Normal/Copy/Anim/${direction}/${String(index).padStart(4, "0")}`,
      sourceSize: { w: 2, h: 2 }
    })
    const atlasPath = path.join(dir, "atlas.json")
    fs.writeFileSync(
      atlasPath,
      JSON.stringify({
        textures: [
          { frames: [frame(1, 1), frame(0, 1), frame(1, 0), frame(0, 0)] }
        ]
      })
    )
    await writeBodyOffsets(dir, "0643", atlasPath)
    const atlas = JSON.parse(fs.readFileSync(atlasPath, "utf8"))
    assert.deepEqual(atlas.bodyOffsets.Normal.Copy, {
      "0": [
        [1, 0],
        [0, 1]
      ],
      "1": [
        [0, 1],
        [1, 0]
      ]
    })
    assert.deepEqual(
      getBodyOffset(atlas.bodyOffsets, "Normal/Copy/Anim/1/0001"),
      [1, 0]
    )
    assert.equal(
      getBodyOffset(atlas.bodyOffsets, "Normal/Copy/Shadow/1/0001"),
      undefined
    )
    assert.equal(
      getBodyOffset(atlas.bodyOffsets, "Shiny/Copy/Anim/1/0001"),
      undefined
    )
    assert.equal(getBodyOffset(undefined, "Normal/Copy/Anim/1/0001"), undefined)
    const scene = {
      cache: {
        json: {
          get: (key: string) =>
            key === "pokemon-atlas-0643" ? { o: atlas.bodyOffsets } : undefined
        }
      }
    }
    assert.deepEqual(
      getPokemonBodyOffset(scene, "0643", "Normal/Copy/Anim/1/0001"),
      [1, 0]
    )
    assert.equal(
      getPokemonBodyOffset(scene, "0001", "Normal/Copy/Anim/1/0001"),
      undefined
    )

    image.setPixelColor(0x00000000, 1, 0)
    await image.write(imagePath)
    const previousAtlas = fs.readFileSync(atlasPath, "utf8")
    await assert.rejects(
      writeBodyOffsets(dir, "0643", atlasPath),
      /Normal\/Copy\/Anim\/0\/0000/
    )
    assert.equal(fs.readFileSync(atlasPath, "utf8"), previousAtlas)

    image.setPixelColor(0x00ff00ff, 1, 0)
    await image.write(imagePath)
    await new Jimp({ width: 2, height: 2 }).write(
      `${path.join(spriteDir, "Idle-Anim")}.png`
    )
    await assert.rejects(
      writeBodyOffsets(dir, "0643", atlasPath),
      /Offset image size mismatch/
    )
    assert.equal(fs.readFileSync(atlasPath, "utf8"), previousAtlas)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("incomplete and empty frames stay absent without reusing old offsets", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokemon-offsets-"))
  try {
    const spriteDir = path.join(dir, "sprite", "0001")
    fs.mkdirSync(spriteDir, { recursive: true })
    fs.writeFileSync(
      path.join(spriteDir, "AnimData.xml"),
      "<AnimData><Anims><Anim><Name>Idle</Name><FrameWidth>2</FrameWidth><FrameHeight>2</FrameHeight></Anim><Anim><Name>Broken</Name><FrameWidth>2</FrameWidth><FrameHeight>2</FrameHeight></Anim></Anims></AnimData>"
    )
    const image = new Jimp({ width: 6, height: 4 })
    image.setPixelColor(0x00ff00ff, 1, 0)
    image.setPixelColor(0x00ff00ff, 5, 1)
    await image.write(`${path.join(spriteDir, "Idle-Offsets")}.png`)
    await new Jimp({ width: 6, height: 4 }).write(
      `${path.join(spriteDir, "Idle-Anim")}.png`
    )
    const frame = (action: string, direction: number, index: number) => ({
      filename: `Normal/${action}/Anim/${direction}/${String(index).padStart(4, "0")}`,
      sourceSize: { w: 2, h: 2 }
    })
    const atlasPath = path.join(dir, "atlas.json")
    fs.writeFileSync(
      atlasPath,
      JSON.stringify({
        bodyOffsets: { Old: {} },
        textures: [
          {
            frames: [
              frame("Idle", 0, 0),
              frame("Idle", 0, 1),
              frame("Idle", 0, 2),
              frame("Idle", 1, 0),
              frame("Broken", 0, 0)
            ]
          }
        ]
      })
    )
    const report = await writeBodyOffsets(
      dir,
      "0001",
      atlasPath,
      (name) => name !== "Normal/Idle/Anim/0/0001"
    )
    assert.equal(report.extractedFrames, 2)
    assert.equal(report.emptyFrames, 1)
    assert.equal(report.staleFrames, 1)
    assert.equal(report.unavailableFrames, 1)
    assert.equal(report.unavailableImages.length, 1)
    assert.match(report.unavailableImages[0].path, /Broken-Offsets\.png$/)
    const atlas = JSON.parse(fs.readFileSync(atlasPath, "utf8"))
    assert.deepEqual(atlas.bodyOffsets.Normal.Idle["0"], [[1, 0], null, [1, 1]])
    assert.deepEqual(atlas.bodyOffsets.Normal.Idle["1"], [null])
    assert.equal(
      getBodyOffset(atlas.bodyOffsets, "Normal/Idle/Anim/0/0001"),
      undefined
    )
    assert.equal(atlas.bodyOffsets.Old, undefined)

    fs.writeFileSync(path.join(spriteDir, "Broken-Offsets.png"), "invalid PNG")
    const invalidImageReport = await writeBodyOffsets(
      dir,
      "0001",
      atlasPath,
      (name) => name !== "Normal/Idle/Anim/0/0001"
    )
    assert.equal(invalidImageReport.unavailableFrames, 1)
    assert.equal(invalidImageReport.unavailableImages.length, 1)

    await writeBodyOffsets(dir, "0001", atlasPath, () => false)
    const emptyAtlas = JSON.parse(fs.readFileSync(atlasPath, "utf8"))
    assert.equal(emptyAtlas.bodyOffsets, undefined)
    emptyAtlas.textures[0].frames.push(frame("Idle", 0, 0))
    fs.writeFileSync(atlasPath, JSON.stringify(emptyAtlas))
    const previousAtlas = fs.readFileSync(atlasPath, "utf8")
    await assert.rejects(
      writeBodyOffsets(dir, "0001", atlasPath, () => false),
      /Duplicate atlas frame/
    )
    assert.equal(fs.readFileSync(atlasPath, "utf8"), previousAtlas)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("only frames actually split in this run receive offsets", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokemon-offsets-split-"))
  const oldCwd = process.cwd()
  const oldLogLevel = logger.getLevel()
  try {
    const spriteDir = path.join(dir, "source", "sprite", "0001")
    const workDir = path.join(dir, "work")
    fs.mkdirSync(spriteDir, { recursive: true })
    fs.mkdirSync(workDir)
    fs.writeFileSync(
      path.join(spriteDir, "AnimData.xml"),
      "<AnimData><ShadowSize>2</ShadowSize><Anims><Anim><Name>Idle</Name><FrameWidth>2</FrameWidth><FrameHeight>2</FrameHeight><Durations><Duration>4</Duration><Duration>4</Duration></Durations></Anim><Anim><Name>Walk</Name><CopyOf>Idle</CopyOf></Anim></Anims></AnimData>"
    )
    const anim = new Jimp({ width: 4, height: 2, color: 0xffffffff })
    await anim.write(`${path.join(spriteDir, "Idle-Anim")}.png`)
    await anim.write(`${path.join(spriteDir, "Idle-Shadow")}.png`)
    const offsets = new Jimp({ width: 4, height: 2 })
    offsets.setPixelColor(0x00ff00ff, 0, 0)
    offsets.setPixelColor(0x00ff00ff, 3, 1)
    await offsets.write(`${path.join(spriteDir, "Idle-Offsets")}.png`)
    process.chdir(workDir)
    logger.setLevel("silent")
    const splitter = new SpriteSheetProcessor()
    await splitter.splitIndex(path.join(dir, "source"), "0001")
    assert.equal(
      splitter.isFreshAnimationFrame("0001", "Normal/Idle/Anim/0/0001"),
      true
    )
    assert.equal(
      splitter.isFreshAnimationFrame("0001", "Normal/Idle/Anim/0/0002"),
      false
    )
    assert.equal(
      splitter.isFreshAnimationFrame("0001", "Shiny/Idle/Anim/0/0000"),
      false
    )

    const atlasPath = path.join(workDir, "atlas.json")
    fs.writeFileSync(
      atlasPath,
      JSON.stringify({
        textures: [
          {
            frames: [0, 1, 2].map((index) => ({
              filename: `Normal/Idle/Anim/0/${String(index).padStart(4, "0")}`,
              sourceSize: { w: 2, h: 2 }
            }))
          }
        ]
      })
    )
    const report = await writeBodyOffsets(
      path.join(dir, "source"),
      "0001",
      atlasPath,
      (name) => splitter.isFreshAnimationFrame("0001", name)
    )
    assert.equal(report.staleFrames, 1)
    assert.deepEqual(
      JSON.parse(fs.readFileSync(atlasPath, "utf8")).bodyOffsets.Normal.Idle[
        "0"
      ],
      [
        [0, 0],
        [1, 1]
      ]
    )
  } finally {
    process.chdir(oldCwd)
    logger.setLevel(oldLogLevel)
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("sprite splitting preserves animation pixels and shadow size rules", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokemon-split-"))
  const oldCwd = process.cwd()
  const oldLogLevel = logger.getLevel()
  try {
    const spriteDir = path.join(dir, "source", "sprite", "0001")
    const workDir = path.join(dir, "work")
    fs.mkdirSync(spriteDir, { recursive: true })
    fs.mkdirSync(workDir)
    const pixels = [
      [0xff0000ff, 0x0000ffff, 0xff000080, 0x0000ff80],
      [0x00ff00ff, 0xffffffff, 0xff00ff80, 0x12345600],
      [0xff000000, 0x0000ff00, 0x00000080, 0x00ff00ff],
      [0xff0000ff, 0x0000ffff, 0xffff00ff, 0x00ffffff]
    ]
    const image = new Jimp({ width: 4, height: 4 })
    pixels.forEach((row, y) =>
      row.forEach((color, x) => image.setPixelColor(color, x, y))
    )
    await image.write(`${path.join(spriteDir, "Idle-Anim")}.png`)
    await image.write(`${path.join(spriteDir, "Idle-Shadow")}.png`)
    const shadowPixels = [
      [
        [0, 0, 0, 0],
        [0x000000ff, 0x000000ff, 0x00000080, 0x12345600],
        [0, 0, 0x00000080, 0x000000ff],
        [0, 0, 0x000000ff, 0x000000ff]
      ],
      [
        [0x000000ff, 0, 0x00000080, 0],
        [0x000000ff, 0x000000ff, 0x00000080, 0x12345600],
        [0xff000000, 0, 0x00000080, 0x000000ff],
        [0x000000ff, 0, 0x000000ff, 0x000000ff]
      ],
      [
        [0x000000ff, 0x000000ff, 0x00000080, 0x00000080],
        [0x000000ff, 0x000000ff, 0x00000080, 0x12345600],
        [0xff000000, 0x0000ff00, 0x00000080, 0x000000ff],
        [0x000000ff, 0x000000ff, 0x000000ff, 0x000000ff]
      ]
    ]
    process.chdir(workDir)
    logger.setLevel("silent")
    for (let shadowSize = 0; shadowSize < 3; shadowSize++) {
      fs.writeFileSync(
        path.join(spriteDir, "AnimData.xml"),
        `<AnimData><ShadowSize>${shadowSize}</ShadowSize><Anims><Anim><Name>Idle</Name><FrameWidth>2</FrameWidth><FrameHeight>2</FrameHeight><Durations><Duration>4</Duration><Duration>4</Duration></Durations></Anim><Anim><Name>Walk</Name><CopyOf>Idle</CopyOf></Anim></Anims></AnimData>`
      )
      await new SpriteSheetProcessor().splitIndex(
        path.join(dir, "source"),
        "0001"
      )
      for (const action of ["Idle", "Walk"]) {
        for (const [type, expected] of [
          ["Anim", pixels],
          ["Shadow", shadowPixels[shadowSize]]
        ] as const) {
          for (let direction = 0; direction < 2; direction++) {
            for (let frame = 0; frame < 2; frame++) {
              const output = await Jimp.read(
                path.join(
                  workDir,
                  "split",
                  "0001",
                  "Normal",
                  action,
                  type,
                  String(direction),
                  `${String(frame).padStart(4, "0")}.png`
                )
              )
              assert.equal(output.width, 2)
              assert.equal(output.height, 2)
              for (let y = 0; y < 2; y++) {
                for (let x = 0; x < 2; x++) {
                  assert.equal(
                    output.getPixelColor(x, y),
                    expected[direction * 2 + y][frame * 2 + x],
                    `${shadowSize}/${action}/${type}/${direction}/${frame}/${x}/${y}`
                  )
                }
              }
            }
          }
        }
      }
    }
  } finally {
    process.chdir(oldCwd)
    logger.setLevel(oldLogLevel)
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test("sprite variant paths match the generator's shiny layout", () => {
  assert.equal(spriteVariantPath("0643", true), "0643/0000/0001")
  assert.equal(spriteVariantPath("0643-0001", true), "0643/0001/0001")
  assert.equal(
    spriteVariantPath("0643-0001-0000-0002", true),
    "0643/0001/0001/0002"
  )
})
