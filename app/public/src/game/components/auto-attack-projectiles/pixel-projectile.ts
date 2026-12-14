import type { GameObjects } from "phaser"
import Phaser from "phaser"
import { DEPTH } from "../../depths"
import { ART_SCALE, ensurePixelArt, playPixelEffect } from "./pixel-art"
import type { PixelArt } from "./pixel-art-grid"

type BoltAxes<T> = {
  horizontal: T
  vertical: T
  /** Top left to bottom right on screen. */
  diagonalDown: T
  /** Bottom left to top right on screen. */
  diagonalUp: T
}

/**
 * Pieces per exact grid axis, each spanning `step` art px on each moving axis and crossing its box's
 * center; forks are drawn from their box's first pixel along their axis.
 */
export type BoltTrailArt = {
  pieces: BoltAxes<PixelArt[]>
  forks: BoltAxes<PixelArt>
  step: number
  /** Chance that a fork branches off a piece. */
  forkChance: number
  /** Chance that a piece is left out, never twice in a row. */
  gapChance: number
}

type PixelProjectileTrail =
  | {
      trail: PixelArt
      /** ms between two trail pieces. */
      trailInterval: number
      /** Trail pieces alternate this many px on each side of the path. */
      trailJitter: number
    }
  | {
      /** A bolt laid end to end from the launch point, piece by piece as the head moves. */
      bolt: BoltTrailArt
    }

export type PixelProjectileArt = {
  /** Symmetric and never rotated: rotating pixel art breaks its grid. Direction comes from the trail. */
  head: PixelArt
  launch: PixelArt
  impact: PixelArt
} & PixelProjectileTrail

const EIGHTH_TURN = Math.PI / 4

/** One of the grid's 8 exact directions, as -1, 0 or 1 per axis. */
function getOctantStep(octant: number) {
  return {
    x: Math.round(Math.cos(octant * EIGHTH_TURN)),
    y: Math.round(Math.sin(octant * EIGHTH_TURN))
  }
}

function getBoltAxis(stepX: number, stepY: number): keyof BoltAxes<unknown> {
  if (stepY === 0) return "horizontal"
  if (stepX === 0) return "vertical"
  return stepX === stepY ? "diagonalDown" : "diagonalUp"
}

const pick = <T>(values: T[]) =>
  values[Math.floor(Math.random() * values.length)]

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
    // End of the bolt laid so far, and whether its last piece was left out.
    const boltEnd = { x: 0, y: 0 }
    let lastPieceSkipped = false
    const layBolt = (bolt: BoltTrailArt) => {
      const length = bolt.step * ART_SCALE
      // Each piece points from the bolt's end toward the head, so the bolt bends back onto the path.
      for (let i = 0; i < 8; i++) {
        const dx = container.x - boltEnd.x
        const dy = container.y - boltEnd.y
        if (Math.hypot(dx, dy) < length) return
        const octant = Math.round(Math.atan2(dy, dx) / EIGHTH_TURN)
        const step = getOctantStep(octant)
        const centerX = boltEnd.x + (step.x * length) / 2
        const centerY = boltEnd.y + (step.y * length) / 2
        boltEnd.x += step.x * length
        boltEnd.y += step.y * length
        // A gap now and then makes the bolt crackle instead of reading as a chain.
        const skip = !lastPieceSkipped && Math.random() < bolt.gapChance
        lastPieceSkipped = skip
        if (skip) continue
        const pieces = bolt.pieces[getBoltAxis(step.x, step.y)]
        // A random flicker phase: pieces laid together do not blink together.
        playPixelEffect(
          scene,
          pick(pieces),
          centerX,
          centerY,
          DEPTH.PROJECTILE - 0.5,
          0,
          Math.random() < 0.5 ? 0 : 1
        )
        if (Math.random() >= bolt.forkChance) continue
        // The fork leans forward, an eighth turn to either side of the bolt.
        const fork = getOctantStep(octant + (Math.random() < 0.5 ? 1 : -1))
        const forkArt = bolt.forks[getBoltAxis(fork.x, fork.y)]
        const forkWidth = forkArt.frames[0][0].length
        const forkHeight = forkArt.frames[0].length
        // Its box starts at the piece's center and extends toward the fork's direction.
        playPixelEffect(
          scene,
          forkArt,
          centerX + (fork.x * (forkWidth - 1) * ART_SCALE) / 2,
          centerY + (fork.y * (forkHeight - 1) * ART_SCALE) / 2,
          DEPTH.PROJECTILE - 0.5
        )
      }
    }
    const update = () => {
      if (!container.active) return
      // The container follows the curve's tangent; the pixel art must stay upright.
      head.setRotation(-container.rotation)
      if ("bolt" in art) {
        layBolt(art.bolt)
        return
      }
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
      boltEnd.x = container.x
      boltEnd.y = container.y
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
