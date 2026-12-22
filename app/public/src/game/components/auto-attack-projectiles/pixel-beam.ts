import Phaser from "phaser"
import { ART_SCALE } from "./art-scale"
import type { PixelArt } from "./pixel-art-grid"

/**
 * Art px a beam may stray from the grid axis or diagonal nearest it and still be drawn on it: two bodies a
 * few px apart in height otherwise break a long level beam with a lone step, which reads as a kink. Half
 * of it lies at each end, under the launch cue and under the impact.
 */
const SNAP_DEVIATION = 6

type BeamPoint = {
  x: number
  y: number
  /** Art px from the start along the major axis: picks the cross-section's column. */
  step: number
}

/**
 * The core pixels of a straight line from (0, 0) to (x, y), in art px, one per art px along its major
 * axis (the one it moves most along).
 */
function getBeamLine(x: number, y: number) {
  const alongX = Math.abs(x) >= Math.abs(y)
  const direction = (alongX ? x : y) < 0 ? -1 : 1
  const along = Math.round(Math.abs(alongX ? x : y))
  const across = alongX ? y : x
  const slope = Math.round(across / Math.max(along, 1))
  const deviation = across - slope * along
  const snapped = Math.abs(deviation) <= SNAP_DEVIATION
  const points: BeamPoint[] = []
  for (let step = 0; step <= along; step++) {
    const offset = Math.round(
      snapped
        ? slope * step + deviation / 2
        : (across * step) / Math.max(along, 1)
    )
    points.push(
      alongX
        ? { x: step * direction, y: offset, step }
        : { x: offset, y: step * direction, step }
    )
  }
  return { alongX, points }
}

let nextBeamId = 0

/**
 * Plays a beam of pixel art at once from one world point to another, painted at art resolution on a
 * canvas of its own and shown at `scale`: a straight pixel line at any angle, which pieces laid on the
 * grid's axes cannot draw, in one texture rather than a sprite per art px. `art` is the beam's
 * cross-section: rows stand across the line (the middle row on it), columns repeat along it. Its frames
 * play once along the whole beam, then the beam is removed.
 */
export function playPixelBeam(
  scene: Phaser.Scene,
  art: PixelArt,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  depth: number,
  scale = ART_SCALE
) {
  // Art px (0, 0) is centered on the start, its edges on whole screen px.
  const originX = Math.round(fromX - scale / 2)
  const originY = Math.round(fromY - scale / 2)
  const { alongX, points } = getBeamLine(
    (toX - fromX) / scale,
    (toY - fromY) / scale
  )
  const middle = Math.floor((art.frames[0].length - 1) / 2)
  let left = 0
  let top = 0
  let right = 0
  let bottom = 0
  for (const point of points) {
    left = Math.min(left, point.x - middle)
    top = Math.min(top, point.y - middle)
    right = Math.max(right, point.x + middle + 1)
    bottom = Math.max(bottom, point.y + middle + 1)
  }
  const key = `${art.key}/${nextBeamId++}`
  const texture = scene.textures.createCanvas(key, right - left, bottom - top)
  if (!texture) return
  const image = scene.add
    .image(originX + left * scale, originY + top * scale, key)
    .setOrigin(0)
    .setScale(scale)
    .setDepth(depth)
  const group = (scene as { abilitiesVfxGroup?: Phaser.GameObjects.Group })
    .abilitiesVfxGroup
  group?.add(image)

  const paint = (frame: string[]) => {
    const context = texture.context
    context.clearRect(0, 0, texture.width, texture.height)
    for (let row = 0; row < frame.length; row++) {
      const offset = row - middle
      const pattern = frame[row]
      for (const point of points) {
        const color = art.palette[pattern[point.step % pattern.length]]
        if (!color) continue
        context.fillStyle = color
        context.fillRect(
          point.x - left + (alongX ? 0 : offset),
          point.y - top + (alongX ? offset : 0),
          1,
          1
        )
      }
    }
    texture.refresh()
  }

  const start = scene.time.now
  let frameIndex = 0
  paint(art.frames[0])
  const update = () => {
    const frame = Math.floor((scene.time.now - start) / art.frameDuration)
    if (frame >= art.frames.length) {
      image.destroy()
      return
    }
    if (frame === frameIndex) return
    frameIndex = frame
    paint(art.frames[frame])
  }
  scene.events.on(Phaser.Scenes.Events.UPDATE, update)
  // Clearing the VFX group at the end of a fight destroys the image too: its canvas goes with it.
  image.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, update)
    if (scene.textures.exists(key)) scene.textures.remove(key)
  })
}
