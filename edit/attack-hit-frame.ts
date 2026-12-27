import { XMLParser } from "fast-xml-parser"
import fs from "fs"
import path from "path"
import { PNG } from "pngjs"
import { scanBodyPoint } from "./sprite-offsets"

type Bitmap = { width: number; height: number; data: Uint8Array }

interface AttackAnim {
  Name: string
  CopyOf?: string
  FrameWidth?: number
  FrameHeight?: number
  HitFrame?: number
  Durations?: { Duration: number | number[] }
}

export type AttackDelay = {
  /** Ticks before the attack hits (or the projectile leaves). */
  d: number
  /** Total ticks of the attack animation. */
  t: number
  /** dash: end of the dash; hitFrame: no dash, SpriteCollab HitFrame; middle: neither. */
  source: "dash" | "hitFrame" | "middle"
}

/** Facing direction of each row of a SpriteCollab sheet: S, SE, E, NE, N, NW, W, SW (y points down). */
const ROW_DIRECTIONS: [number, number][] = [
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
  [-1, 1]
].map(([x, y]) => {
  const length = Math.hypot(x, y)
  return [x / length, y / length]
})

/** Below this forward movement (in pixels), the animation has no dash to measure. */
export const MIN_DASH_PX = 4
/** A frame within this distance of the maximum forward movement counts as the end of the dash. */
export const DASH_END_TOLERANCE_PX = 2

/**
 * Forward movement of the body marker for each frame of an animation, in pixels: its displacement
 * from frame 0 towards the facing direction of each row, averaged over the 8 rows.
 * Returns null when the sheet does not have 8 rows or a frame has no body marker.
 */
export function forwardMovement(
  offsets: Bitmap,
  frameWidth: number,
  frameHeight: number,
  frameCount: number
): number[] | null {
  if (offsets.height !== frameHeight * ROW_DIRECTIONS.length) return null
  if (offsets.width < frameWidth * frameCount) return null
  const movement = new Array<number>(frameCount).fill(0)
  for (let row = 0; row < ROW_DIRECTIONS.length; row++) {
    const [dirX, dirY] = ROW_DIRECTIONS[row]
    let origin: [number, number] | undefined
    for (let frame = 0; frame < frameCount; frame++) {
      const point = scanBodyPoint(
        offsets,
        frame * frameWidth,
        row * frameHeight,
        frameWidth,
        frameHeight
      )
      if (!point) return null
      origin ??= point
      movement[frame] +=
        ((point[0] - origin[0]) * dirX + (point[1] - origin[1]) * dirY) /
        ROW_DIRECTIONS.length
    }
  }
  return movement
}

/**
 * The frame where the dash ends and the attack presumably hits the target: the first frame where
 * the body reaches its maximum forward movement. Returns null when the animation has no dash.
 */
export function findDashEndFrame(movement: number[]): number | null {
  const max = Math.max(...movement)
  if (!(max >= MIN_DASH_PX)) return null
  return movement.findIndex((value) => value >= max - DASH_END_TOLERANCE_PX)
}

/**
 * Timing of an attack animation from a SpriteCollab sprite folder.
 *
 * The hit is placed at the start of the frame where the dash ends. Animations without a dash
 * (projectiles, spins, ...) fall back to the SpriteCollab HitFrame, then to the middle of the
 * animation. Returns null when the animation or its durations are missing.
 */
export function computeAttackDelay(
  variantDir: string,
  animName: string
): AttackDelay | null {
  const parsed = new XMLParser().parse(
    fs.readFileSync(path.join(variantDir, "AnimData.xml"))
  ) as { AnimData: { Anims: { Anim: AttackAnim | AttackAnim[] } } }
  const anims = [parsed.AnimData.Anims.Anim].flat()
  let anim = anims.find((a) => a.Name === animName)
  if (anim?.CopyOf) anim = anims.find((a) => a.Name === anim?.CopyOf) ?? anim
  if (!anim?.Durations?.Duration) return null
  const durations = [anim.Durations.Duration].flat()
  const t = durations.reduce((sum, d) => sum + d, 0)
  const ticksBefore = (frame: number) =>
    durations.slice(0, frame).reduce((sum, d) => sum + d, 0)

  const dashEnd = findDashEnd(variantDir, anim, durations.length)
  if (dashEnd !== null) return { d: ticksBefore(dashEnd), t, source: "dash" }
  if (
    typeof anim.HitFrame === "number" &&
    anim.HitFrame >= 0 &&
    anim.HitFrame < durations.length
  ) {
    return { d: ticksBefore(anim.HitFrame), t, source: "hitFrame" }
  }
  return { d: Math.round(t / 2), t, source: "middle" }
}

function findDashEnd(
  variantDir: string,
  anim: AttackAnim,
  frameCount: number
): number | null {
  if (!anim.FrameWidth || !anim.FrameHeight) return null
  let offsets: PNG
  try {
    offsets = PNG.sync.read(
      fs.readFileSync(path.join(variantDir, `${anim.Name}-Offsets.png`))
    )
  } catch {
    return null
  }
  let movement: number[] | null
  try {
    movement = forwardMovement(
      offsets,
      anim.FrameWidth,
      anim.FrameHeight,
      frameCount
    )
  } catch {
    return null // several body markers in a frame
  }
  return movement && findDashEndFrame(movement)
}
