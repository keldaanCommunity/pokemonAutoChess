import type { GameObjects } from "phaser"
import Phaser from "phaser"
import type { Orientation } from "../../../../../types/enum/Game"
import { DEPTH } from "../../depths"
import { alignPixelCenter } from "./art-scale"
import { ART_SCALE, ensurePixelArt, playPixelEffect } from "./pixel-art"
import type { PixelArt } from "./pixel-art-grid"
import { playPixelBeam } from "./pixel-beam"

/** Writes where the part that fires is on its caster this frame into `out`, and returns it. */
export type ChargePoint = (out: { x: number; y: number }) => {
  x: number
  y: number
}

export type BoltAxes<T> = {
  horizontal: T
  vertical: T
  /** Top left to bottom right on screen. */
  diagonalDown: T
  /** Bottom left to top right on screen. */
  diagonalUp: T
}

/**
 * Pieces per exact grid axis, laid every `step` art px on each moving axis and centered between two
 * steps; forks are drawn from their box's first pixel along their axis, from the piece's center.
 */
export type BoltTrailArt = {
  pieces: BoltAxes<PixelArt[]>
  step: number
  forks?: BoltAxes<PixelArt>
  /** Chance that a fork branches off a piece (needs `forks`). */
  forkChance?: number
  /** Chance that a piece is left out, never twice in a row. */
  gapChance?: number
  /** Start each piece on frame 0 or 1 at random, so pieces laid together do not blink together. */
  randomPhase?: boolean
}

type PixelProjectileTrail = {
  /**
   * Pieces dropped behind the head every `interval` ms, `jitter` px to alternate sides of the path. Several
   * arts are dropped in turn, from a random one, so neighbors always differ.
   */
  trail?: {
    art: PixelArt | PixelArt[]
    interval: number
    jitter: number
    /**
     * Wind the pieces around the path instead: one every `spacing` px flown (in place of `interval`,
     * spread along each frame's move so the strand stays whole at any speed), `jitter` px to either side
     * along a sine with one turn every `pitch` px; `art` on the front half of each turn, `back` on the
     * back half, drawn below it.
     */
    helix?: { pitch: number; spacing: number; back: PixelArt }
  }
  /** A bolt laid end to end from the launch point, piece by piece as the head moves. */
  bolt?: BoltTrailArt
}

export type PixelProjectileArt = {
  /**
   * Never rotated: rotating pixel art breaks its grid. Either symmetric (direction comes from the trail)
   * or one art per exact grid axis, picked from the flight direction. None for a beam.
   */
  head?: PixelArt | BoltAxes<PixelArt>
  /** Plays at the launch point when the head flies off, or when a beam fires. */
  launch: PixelArt
  impact: PixelArt
  /**
   * An instant beam instead of a flying head: the projectile flies unseen; on arrival, dodged or not,
   * `art` is drawn at once from the charge to where the projectile landed (see `playPixelBeam`) and
   * `launch` flashes at its start.
   */
  beam?: {
    art: PixelArt
  }
  /**
   * Loops on `origin` from the start of the attack, following the pose through the wind-up: until the
   * shot for a head, until the beam fires for a beam.
   */
  charge?: PixelArt
  /**
   * The part of the caster that fires (a cannon, antlers), per sprite direction, in sprite px from the body
   * center of the caster's frame. A beam charges there through the attack; a head leaves from there, read
   * on the frame shown at the shot. Without it, the shot leaves from the caster's edge toward the target.
   */
  origin?: Record<Orientation, [number, number]>
  /** Fly straight at the target, without the arc and the random aim offset of the other types. */
  straight?: boolean
  /**
   * Travel straight along the ground, from the caster's feet to the target's, drawn below the Pokemon
   * like their shadows; the impact still plays above the target.
   */
  underground?: boolean
  /**
   * Float to the target, weightless: no arc and no random aim offset, a sideways sine weave instead
   * (amplitude and wavelength in px); the first sway's side is random.
   */
  wobble?: {
    amplitude: number
    wavelength: number
    /** Shortest time for one full sway, in ms: a short flight draws fewer waves instead of jittering. */
    minPeriod: number
  }
  /**
   * Telekinetic throw: no arc and no random aim offset; held `lift` px up off the caster, then thrown
   * straight at the target, speeding up (`power`, `hold`: see `ProjectileTelekinesis`).
   */
  telekinesis?: { lift: number; power: number; hold: number }
} & PixelProjectileTrail

const isPixelArt = (head: PixelArt | BoltAxes<PixelArt>): head is PixelArt =>
  "frames" in head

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

/** The exact grid axis nearest an angle. */
function getAngleAxis(angle: number) {
  const step = getOctantStep(Math.round(angle / EIGHTH_TURN))
  return getBoltAxis(step.x, step.y)
}

const pick = <T>(values: T[]) =>
  values[Math.floor(Math.random() * values.length)]

/**
 * A type's ranged auto attack: its head flies, its trail stays behind, launch and impact play in place.
 * `scale` is the screen px per art pixel of the whole shot (a whole number); the trail's offsets and
 * spacings, set in px for `ART_SCALE`, grow with it so the shot keeps its shape.
 */
export function createPixelProjectileRenderer(art: PixelProjectileArt) {
  return (
    projectile: GameObjects.Graphics,
    container: GameObjects.Container,
    scene: Phaser.Scene,
    scale = ART_SCALE,
    chargePoint?: ChargePoint
  ) => {
    projectile.setVisible(false)
    const growth = scale / ART_SCALE
    const trailDepth = art.underground
      ? DEPTH.HIT_FX_BELOW_POKEMON
      : DEPTH.PROJECTILE - 0.5

    const headArts = art.head
    const getHeadArt = () =>
      headArts &&
      (isPixelArt(headArts)
        ? headArts
        : headArts[getAngleAxis(container.rotation)])
    let headArt = getHeadArt()
    const head =
      headArt &&
      scene.add.sprite(0, 0, ensurePixelArt(scene, headArt), 0).setScale(scale)
    if (head) container.add(head)
    const playHead = () => {
      if (head && headArt) {
        head.anims.play({ key: ensurePixelArt(scene, headArt), repeat: -1 })
      }
    }

    // The projectile is made when the attack starts: a charge plays on its caster through the wind-up (and
    // a beam's unseen flight), following it as it moves through its attack.
    const launchPoint = { x: container.x, y: container.y }
    const group = (scene as { abilitiesVfxGroup?: Phaser.GameObjects.Group })
      .abilitiesVfxGroup
    const chargeArt = art.charge
    const charge =
      chargeArt &&
      scene.add
        .sprite(0, 0, ensurePixelArt(scene, chargeArt), 0)
        .setScale(scale)
        .setDepth(DEPTH.PROJECTILE)
        .play({ key: ensurePixelArt(scene, chargeArt), repeat: -1 })
    if (charge) group?.add(charge)
    const followCaster = () => {
      if (!charge?.active || !chargeArt) return
      chargePoint?.(launchPoint)
      charge.setPosition(
        alignPixelCenter(launchPoint.x, chargeArt.frames[0][0].length, scale),
        alignPixelCenter(launchPoint.y, chargeArt.frames[0].length, scale)
      )
    }
    followCaster()
    if (charge) scene.events.on(Phaser.Scenes.Events.UPDATE, followCaster)
    const removeCharge = () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, followCaster)
      if (charge?.active) charge.destroy()
    }

    let lastTrailAt = -Infinity
    let trailSide = 1
    // Distance flown since the launch, for the helix; and where the head was on the last frame.
    let flown = 0
    const lastPosition = { x: 0, y: 0 }
    const trailArts = art.trail && [art.trail.art].flat()
    let trailIndex = trailArts
      ? Math.floor(Math.random() * trailArts.length)
      : 0
    // End of the bolt laid so far, and whether its last piece was left out.
    const boltEnd = { x: 0, y: 0 }
    let lastPieceSkipped = false
    const layBolt = (bolt: BoltTrailArt) => {
      const length = bolt.step * scale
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
        const skip = !lastPieceSkipped && Math.random() < (bolt.gapChance ?? 0)
        lastPieceSkipped = skip
        if (skip) continue
        const pieces = bolt.pieces[getBoltAxis(step.x, step.y)]
        // A random flicker phase: pieces laid together do not blink together.
        playPixelEffect(
          scene,
          pick(pieces),
          centerX,
          centerY,
          trailDepth,
          0,
          bolt.randomPhase && Math.random() < 0.5 ? 1 : 0,
          scale
        )
        if (!bolt.forks || Math.random() >= (bolt.forkChance ?? 0)) continue
        // The fork leans forward, an eighth turn to either side of the bolt.
        const fork = getOctantStep(octant + (Math.random() < 0.5 ? 1 : -1))
        const forkArt = bolt.forks[getBoltAxis(fork.x, fork.y)]
        const forkWidth = forkArt.frames[0][0].length
        const forkHeight = forkArt.frames[0].length
        // Its box starts at the piece's center and extends toward the fork's direction.
        playPixelEffect(
          scene,
          forkArt,
          centerX + (fork.x * (forkWidth - 1) * scale) / 2,
          centerY + (fork.y * (forkHeight - 1) * scale) / 2,
          trailDepth,
          0,
          0,
          scale
        )
      }
    }
    const frontArt = trailArts?.[0]
    let nextPieceAt = 0
    const windHelix = (
      helix: NonNullable<NonNullable<PixelProjectileArt["trail"]>["helix"]>,
      amplitude: number
    ) => {
      const pitch = helix.pitch * growth
      const spacing = helix.spacing * growth
      const dx = container.x - lastPosition.x
      const dy = container.y - lastPosition.y
      const move = Math.hypot(dx, dy)
      const normal = container.rotation + Math.PI / 2
      // Pieces left behind during this frame's move sit along it, not all on the head.
      while (frontArt && nextPieceAt <= flown + move) {
        const back = move > 0 ? (flown + move - nextPieceAt) / move : 0
        const turn = (nextPieceAt / pitch) * 2 * Math.PI
        const offset = Math.sin(turn) * amplitude
        const behind = Math.cos(turn) < 0
        playPixelEffect(
          scene,
          behind ? helix.back : frontArt,
          container.x - dx * back + Math.cos(normal) * offset,
          container.y - dy * back + Math.sin(normal) * offset,
          behind ? trailDepth - 0.01 : trailDepth,
          0,
          0,
          scale
        )
        nextPieceAt += spacing
      }
      flown += move
      lastPosition.x = container.x
      lastPosition.y = container.y
    }
    const update = () => {
      if (!container.active) return
      // The container follows the curve's tangent; the pixel art must stay upright.
      head?.setRotation(-container.rotation)
      const nextHeadArt = getHeadArt()
      if (nextHeadArt !== headArt) {
        headArt = nextHeadArt
        playHead()
      }
      if (art.bolt) layBolt(art.bolt)
      const trail = art.trail
      if (trail?.helix) {
        windHelix(trail.helix, trail.jitter * growth)
        return
      }
      if (!trail || !trailArts) return
      const now = scene.time.now
      if (now - lastTrailAt < trail.interval) return
      lastTrailAt = now
      trailSide = -trailSide
      trailIndex = (trailIndex + 1) % trailArts.length
      const normal = container.rotation + Math.PI / 2
      const offset = trailSide * trail.jitter * growth
      playPixelEffect(
        scene,
        trailArts[trailIndex],
        container.x + Math.cos(normal) * offset,
        container.y + Math.sin(normal) * offset,
        trailDepth,
        0,
        0,
        scale
      )
    }
    const stop = () => scene.events.off(Phaser.Scenes.Events.UPDATE, update)

    container.once("launch", () => {
      if (art.beam) return
      // The head takes over from the charge.
      removeCharge()
      headArt = getHeadArt()
      playHead()
      head?.setRotation(-container.rotation)
      boltEnd.x = container.x
      boltEnd.y = container.y
      lastPosition.x = container.x
      lastPosition.y = container.y
      playPixelEffect(
        scene,
        art.launch,
        container.x,
        container.y,
        art.underground ? DEPTH.HIT_FX_BELOW_POKEMON : DEPTH.PROJECTILE,
        0,
        0,
        scale
      )
      scene.events.on(Phaser.Scenes.Events.UPDATE, update)
    })
    container.once("arrive", () => {
      stop()
      if (!art.beam) return
      removeCharge()
      playPixelBeam(
        scene,
        art.beam.art,
        launchPoint.x,
        launchPoint.y,
        container.x,
        container.y,
        trailDepth,
        scale
      )
      playPixelEffect(
        scene,
        art.launch,
        launchPoint.x,
        launchPoint.y,
        DEPTH.PROJECTILE,
        0,
        0,
        scale
      )
    })
    container.once("impact", () => {
      playPixelEffect(
        scene,
        art.impact,
        container.x,
        container.y,
        DEPTH.HIT_FX_ABOVE_POKEMON,
        0,
        0,
        scale
      )
    })
    container.once(Phaser.GameObjects.Events.DESTROY, () => {
      stop()
      removeCharge()
    })
  }
}
