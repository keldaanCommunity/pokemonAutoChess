import Phaser from "phaser"
import { ART_SCALE, alignPixelCenter } from "./art-scale"
import type { PixelArt } from "./pixel-art-grid"

export { ART_SCALE } from "./art-scale"
export type { PixelArt } from "./pixel-art-grid"

/** Rasterizes the art into a texture once per scene texture manager, then registers its animation. */
export function ensurePixelArt(scene: Phaser.Scene, art: PixelArt) {
  if (!scene.textures.exists(art.key)) {
    const height = art.frames[0].length
    const width = art.frames[0][0].length
    const texture = scene.textures.createCanvas(
      art.key,
      width * art.frames.length,
      height
    )
    if (!texture) return art.key
    const context = texture.getContext()
    art.frames.forEach((frame, index) => {
      frame.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const color = art.palette[row[x]]
          if (!color) continue
          context.fillStyle = color
          context.fillRect(index * width + x, y, 1, 1)
        }
      })
      texture.add(index, 0, index * width, 0, width, height)
    })
    texture.refresh()
  }

  if (!scene.anims.exists(art.key)) {
    scene.anims.create({
      key: art.key,
      frames: art.frames.map((_, frame) => ({ key: art.key, frame })),
      duration: art.frameDuration * art.frames.length
    })
  }
  return art.key
}

/**
 * Finished effect sprites wait here, hidden, for the next effect of their scene. Trails spawn one every
 * few dozen ms per projectile: reusing them spares the allocation and the display list churn.
 */
const effectPools = new WeakMap<Phaser.Scene, Phaser.GameObjects.Sprite[]>()
const MAX_POOLED_EFFECTS = 64

function takePooledSprite(scene: Phaser.Scene) {
  const pool = effectPools.get(scene)
  while (pool?.length) {
    const sprite = pool.pop()!
    // Clearing the VFX group (end of fight) destroys pooled sprites too.
    if (sprite.scene) return sprite
  }
}

function releaseSprite(scene: Phaser.Scene, sprite: Phaser.GameObjects.Sprite) {
  let pool = effectPools.get(scene)
  if (!pool) {
    pool = []
    effectPools.set(scene, pool)
  }
  if (pool.length >= MAX_POOLED_EFFECTS) {
    sprite.destroy()
    return
  }
  sprite.setVisible(false).setActive(false)
  pool.push(sprite)
}

/**
 * Plays a one-shot pixel effect at a world point, `scale` screen px per art pixel (a whole number); the
 * sprite goes back to the pool when done.
 */
export function playPixelEffect(
  scene: Phaser.Scene,
  art: PixelArt,
  x: number,
  y: number,
  depth: number,
  rotation = 0,
  startFrame = 0,
  scale = ART_SCALE
) {
  const key = ensurePixelArt(scene, art)
  const sprite =
    takePooledSprite(scene)?.setTexture(key, 0) ??
    scene.add.sprite(0, 0, key, 0)
  sprite
    .setPosition(
      alignPixelCenter(x, art.frames[0][0].length, scale),
      alignPixelCenter(y, art.frames[0].length, scale)
    )
    .setScale(scale)
    .setRotation(rotation)
    .setDepth(depth)
    .setVisible(true)
    .setActive(true)
  sprite.anims.play({ key, startFrame })
  sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
    if (sprite.scene) releaseSprite(scene, sprite)
  })
  const group = (scene as { abilitiesVfxGroup?: Phaser.GameObjects.Group })
    .abilitiesVfxGroup
  group?.add(sprite)
}
