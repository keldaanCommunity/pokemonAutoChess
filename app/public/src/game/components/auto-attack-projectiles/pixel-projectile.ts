import type { GameObjects } from "phaser"
import Phaser from "phaser"
import { DEPTH } from "../../depths"
import { ART_SCALE, ensurePixelArt, playPixelEffect } from "./pixel-art"
import type { PixelArt } from "./pixel-art-grid"

export type PixelProjectileArt = {
  /** Symmetric and never rotated: rotating pixel art breaks its grid. Direction comes from the trail. */
  head: PixelArt
  trail: PixelArt
  launch: PixelArt
  /** Left out to keep the generic hit sprite on the target (the type is then not in projectilesWithOwnImpact). */
  impact?: PixelArt
  /** ms between two trail pieces. */
  trailInterval: number
  /** Trail pieces alternate this many px on each side of the path. */
  trailJitter: number
}

/** A type's ranged auto attack: its head flies, its trail stays behind, launch and impact play in place. */
export function createPixelProjectileRenderer(art: PixelProjectileArt) {
  return (
    projectile: GameObjects.Graphics,
    container: GameObjects.Container,
    scene: Phaser.Scene
  ) => {
    projectile.setVisible(false)

    const key = ensurePixelArt(scene, art.head)
    const head = scene.add.sprite(0, 0, key, 0).setScale(ART_SCALE)
    container.add(head)

    let lastTrailAt = -Infinity
    let trailSide = 1
    const update = () => {
      if (!container.active) return
      // The container follows the curve's tangent; the pixel art must stay upright.
      head.setRotation(-container.rotation)
      const now = scene.time.now
      if (now - lastTrailAt < art.trailInterval) return
      lastTrailAt = now
      trailSide = -trailSide
      const normal = container.rotation + Math.PI / 2
      const offset = trailSide * art.trailJitter
      playPixelEffect(
        scene,
        art.trail,
        container.x + Math.cos(normal) * offset,
        container.y + Math.sin(normal) * offset,
        DEPTH.PROJECTILE - 0.5
      )
    }
    const stop = () => scene.events.off(Phaser.Scenes.Events.UPDATE, update)

    container.once("launch", () => {
      head.anims.play({ key, repeat: -1 })
      head.setRotation(-container.rotation)
      playPixelEffect(
        scene,
        art.launch,
        container.x,
        container.y,
        DEPTH.PROJECTILE
      )
      scene.events.on(Phaser.Scenes.Events.UPDATE, update)
    })
    container.once("arrive", stop)
    container.once("impact", () => {
      if (!art.impact) return
      playPixelEffect(
        scene,
        art.impact,
        container.x,
        container.y,
        DEPTH.HIT_FX_ABOVE_POKEMON
      )
    })
    container.once(Phaser.GameObjects.Events.DESTROY, stop)
  }
}
