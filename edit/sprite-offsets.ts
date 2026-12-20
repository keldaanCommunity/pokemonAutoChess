import { XMLParser } from "fast-xml-parser"
import fs from "fs"
import { Jimp } from "jimp"
import path from "path"
import { PNG } from "pngjs"
import type {
  BodyPoint,
  PokemonBodyOffsets
} from "../app/public/src/game/pokemon-body-offsets"

interface SpriteAnimation {
  Name: string
  CopyOf?: string
  FrameWidth?: number
  FrameHeight?: number
}

interface AtlasFrame {
  filename: string
  sourceSize: { w: number; h: number }
}

interface PokemonAtlas {
  textures: { frames: AtlasFrame[] }[]
  bodyOffsets?: PokemonBodyOffsets
}

interface ExtractionReport {
  extractedFrames: number
  emptyFrames: number
  staleFrames: number
  staleExamples: string[]
  unavailableFrames: number
  unavailableImages: { path: string; error: unknown }[]
}

export function spriteVariantPath(index: string, shiny: boolean): string {
  const parts = index.split("-")
  if (!shiny) return parts.join("/")
  if (parts.length === 1) return `${parts[0]}/0000/0001`
  if (parts.length === 2) return `${parts.join("/")}/0001`
  return [...parts.slice(0, 2), "0001", ...parts.slice(3)].join("/")
}

export function findBodyPoint(
  bitmap: { width: number; height: number; data: Uint8Array },
  x: number,
  y: number,
  width: number,
  height: number
): BodyPoint {
  const point = scanBodyPoint(bitmap, x, y, width, height)
  if (!point) throw new Error("missing body marker in frame")
  return point
}

export function scanBodyPoint(
  bitmap: { width: number; height: number; data: Uint8Array },
  x: number,
  y: number,
  width: number,
  height: number
): BodyPoint | undefined {
  let point: BodyPoint | undefined
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      const offset = ((y + dy) * bitmap.width + x + dx) * 4
      if (bitmap.data[offset + 3] === 255 && bitmap.data[offset + 1] === 255) {
        if (point) throw new Error("multiple body markers in frame")
        point = [dx, dy]
      }
    }
  }
  return point
}

function isTransparentFrame(
  bitmap: { width: number; data: Uint8Array },
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      if (bitmap.data[((y + dy) * bitmap.width + x + dx) * 4 + 3] !== 0)
        return false
    }
  }
  return true
}

async function readOffsetsImage(imagePath: string): Promise<PNG> {
  const data = await fs.promises.readFile(imagePath)
  return new Promise((resolve, reject) => {
    new PNG().parse(data, (error, image) => {
      if (error) reject(error)
      else resolve(image)
    })
  })
}

export async function writeBodyOffsets(
  spriteCollabPath: string,
  index: string,
  atlasPath: string,
  isFreshFrame?: (frameName: string) => boolean
): Promise<ExtractionReport> {
  const atlas: PokemonAtlas = JSON.parse(fs.readFileSync(atlasPath, "utf8"))
  const offsets: PokemonBodyOffsets = {}
  const animations = new Map<string, SpriteAnimation[]>()
  const offsetImages = new Map<string, PNG>()
  const animImages = new Map<string, Awaited<ReturnType<typeof Jimp.read>>>()
  const unavailableImages = new Map<string, unknown>()
  const seen = new Set<string>()
  const report: ExtractionReport = {
    extractedFrames: 0,
    emptyFrames: 0,
    staleFrames: 0,
    staleExamples: [],
    unavailableFrames: 0,
    unavailableImages: []
  }

  for (const texture of atlas.textures) {
    for (const frame of texture.frames) {
      const [tint, action, type, direction, frameIndex, ...extra] =
        frame.filename.split("/")
      if (type !== "Anim") continue
      if (
        (tint !== "Normal" && tint !== "Shiny") ||
        !action ||
        !/^\d+$/.test(direction ?? "") ||
        !/^\d+$/.test(frameIndex ?? "") ||
        !Number.isSafeInteger(Number(direction)) ||
        !Number.isSafeInteger(Number(frameIndex)) ||
        extra.length
      ) {
        throw new Error(`Invalid atlas frame name: ${frame.filename}`)
      }

      const frameNumber = Number(frameIndex)
      const frameKey = `${tint}/${action}/${Number(direction)}/${frameNumber}`
      if (seen.has(frameKey)) {
        throw new Error(`Duplicate atlas frame: ${index}/${frame.filename}`)
      }
      seen.add(frameKey)
      if (isFreshFrame && !isFreshFrame(frame.filename)) {
        report.staleFrames++
        if (report.staleExamples.length < 3)
          report.staleExamples.push(frame.filename)
        continue
      }

      const variantPath = path.join(
        spriteCollabPath,
        "sprite",
        spriteVariantPath(index, tint === "Shiny")
      )
      let variantAnimations = animations.get(variantPath)
      if (!variantAnimations) {
        const xml = fs.readFileSync(path.join(variantPath, "AnimData.xml"))
        const parsed = new XMLParser().parse(xml) as {
          AnimData: { Anims: { Anim: SpriteAnimation[] } }
        }
        const parsedAnimations = parsed.AnimData.Anims.Anim
        variantAnimations = Array.isArray(parsedAnimations)
          ? parsedAnimations
          : [parsedAnimations]
        animations.set(variantPath, variantAnimations)
      }
      let metadata = variantAnimations.find((anim) => anim.Name === action)
      if (metadata?.CopyOf) {
        metadata = variantAnimations.find(
          (anim) => anim.Name === metadata?.CopyOf
        )
      }
      const width = metadata?.FrameWidth
      const height = metadata?.FrameHeight
      if (
        !metadata ||
        !width ||
        !height ||
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 0 ||
        height < 0
      ) {
        throw new Error(
          `Missing animation metadata for ${index}/${frame.filename}`
        )
      }
      if (frame.sourceSize.w !== width || frame.sourceSize.h !== height) {
        throw new Error(
          `Atlas frame size mismatch for ${index}/${frame.filename}`
        )
      }
      const imagePath = path.join(variantPath, `${metadata.Name}-Offsets.png`)
      if (unavailableImages.has(imagePath)) {
        report.unavailableFrames++
        continue
      }
      let image = offsetImages.get(imagePath)
      if (!image) {
        try {
          image = await readOffsetsImage(imagePath)
        } catch (error) {
          unavailableImages.set(imagePath, error)
          report.unavailableFrames++
          continue
        }
        const animPath = path.join(variantPath, `${metadata.Name}-Anim.png`)
        const animImage = await Jimp.read(animPath)
        if (
          animImage.width !== image.width ||
          animImage.height !== image.height ||
          image.width % width !== 0 ||
          image.height % height !== 0
        ) {
          throw new Error(
            `Offset image size mismatch for ${index}/${frame.filename}: ${imagePath}`
          )
        }
        offsetImages.set(imagePath, image)
      }
      const x = Number(frameIndex) * width
      const y = Number(direction) * height
      if (x + width > image.width || y + height > image.height) {
        throw new Error(
          `Offset frame outside image for ${index}/${frame.filename}`
        )
      }
      let point: BodyPoint | undefined
      try {
        point = scanBodyPoint(image, x, y, width, height)
      } catch (error) {
        throw new Error(`Invalid body offset for ${index}/${frame.filename}`, {
          cause: error
        })
      }
      if (!point) {
        const animPath = path.join(variantPath, `${metadata.Name}-Anim.png`)
        let animImage = animImages.get(animPath)
        if (!animImage) {
          animImage = await Jimp.read(animPath)
          animImages.set(animPath, animImage)
        }
        if (
          animImage.width !== image.width ||
          animImage.height !== image.height ||
          !isTransparentFrame(image, x, y, width, height) ||
          !isTransparentFrame(animImage.bitmap, x, y, width, height)
        ) {
          throw new Error(`Missing body marker for ${index}/${frame.filename}`)
        }
        report.emptyFrames++
      } else {
        report.extractedFrames++
      }
      const frames = (((offsets[tint] ??= {})[action] ??= {})[direction] ??= [])
      while (frames.length <= frameNumber) frames.push(null)
      frames[frameNumber] = point ?? null
    }
  }

  if (!seen.size) throw new Error(`No animation frames for ${index}`)
  if (report.extractedFrames) atlas.bodyOffsets = offsets
  else delete atlas.bodyOffsets
  fs.writeFileSync(atlasPath, JSON.stringify(atlas))
  report.unavailableImages = Array.from(unavailableImages, ([path, error]) => ({
    path,
    error
  }))
  return report
}

if (require.main === module) {
  const [spriteCollabPath, index, atlasPath] = process.argv.slice(2)
  if (!spriteCollabPath || !index || !atlasPath) {
    throw new Error(
      "Usage: tsx sprite-offsets.ts <SpriteCollab path> <index> <atlas JSON>"
    )
  }
  writeBodyOffsets(spriteCollabPath, index, atlasPath)
    .then((report) => {
      for (const issue of report.unavailableImages) {
        console.error(`Cannot read ${issue.path}:`, issue.error)
      }
      console.log(
        `Extracted ${report.extractedFrames} body offsets; ${report.emptyFrames} empty frames.`
      )
      if (report.unavailableImages.length) process.exitCode = 1
    })
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
}
