import type Phaser from "phaser"
import type { GameObjects } from "phaser"
import { AutoAttackProjectile } from "../../../../../types/Animation"
import { Orientation } from "../../../../../types/enum/Game"
import { DEPTH } from "../../depths"
import {
  AMORPHOUS_CELL,
  AMORPHOUS_IMPACT,
  AMORPHOUS_LAUNCH,
  AMORPHOUS_TRAIL
} from "./amorphous"
import { ART_SCALE } from "./art-scale"
import {
  ARTIFICIAL_DOTTED_LINE,
  ARTIFICIAL_IMPACT,
  ARTIFICIAL_LASER,
  ARTIFICIAL_LAUNCH,
  GENESECT_LASER_BEAM,
  GENESECT_LASER_CHARGE,
  GENESECT_LASER_IMPACT,
  GENESECT_LASER_LAUNCH
} from "./artificial"
import { BUG_BEE, BUG_IMPACT, BUG_LAUNCH, BUG_TRAIL } from "./bug"
import { DARK_IMPACT, DARK_LAUNCH, DARK_ORB, DARK_TRAIL } from "./dark"
import {
  DRAGON_GREEN_IMPACT,
  DRAGON_GREEN_LAUNCH,
  DRAGON_GREEN_ORB,
  DRAGON_GREEN_TRAIL,
  DRAGON_GREEN_TRAIL_BACK,
  DRAGON_IMPACT,
  DRAGON_LAUNCH,
  DRAGON_ORB,
  DRAGON_TRAIL,
  DRAGON_TRAIL_BACK
} from "./dragon"
import {
  ELECTRIC_BOLT,
  ELECTRIC_IMPACT,
  ELECTRIC_LAUNCH,
  ELECTRIC_SPARK,
  XURKITREE_SPARK_BALL,
  XURKITREE_SPARK_BOLT,
  XURKITREE_SPARK_IMPACT,
  XURKITREE_SPARK_LAUNCH
} from "./electric"
import { FAIRY_HEART, FAIRY_IMPACT, FAIRY_LAUNCH, FAIRY_TRAIL } from "./fairy"
import {
  FIGHTING_BALL,
  FIGHTING_IMPACT,
  FIGHTING_LAUNCH,
  FIGHTING_TRAIL
} from "./fighting"
import { FIRE_BALL, FIRE_IMPACT, FIRE_LAUNCH, FIRE_TRAIL } from "./fire"
import { FLORA_FLOWER, FLORA_IMPACT, FLORA_LAUNCH, FLORA_TRAIL } from "./flora"
import {
  FLYING_IMPACT,
  FLYING_LAUNCH,
  FLYING_TRAIL,
  FLYING_TWISTER
} from "./flying"
import {
  FOSSIL_IMPACT,
  FOSSIL_LAUNCH,
  FOSSIL_SHELL,
  FOSSIL_TRAIL
} from "./fossil"
import { GHOST_IMPACT, GHOST_LAUNCH, GHOST_SOUL, GHOST_TRAIL } from "./ghost"
import {
  GOURMET_COOKIE,
  GOURMET_IMPACT,
  GOURMET_LAUNCH,
  GOURMET_TRAIL
} from "./gourmet"
import { GRASS_IMPACT, GRASS_LAUNCH, GRASS_LEAF, GRASS_TRAIL } from "./grass"
import {
  GROUND_DUST,
  GROUND_FURROW,
  GROUND_IMPACT,
  GROUND_LAUNCH,
  GROUND_MOUND
} from "./ground"
import { ICE_FLAKE, ICE_IMPACT, ICE_LAUNCH, ICE_TRAIL } from "./ice"
import {
  LIGHT_IMPACT,
  LIGHT_LAUNCH,
  LIGHT_ORB,
  LIGHT_TRAIL,
  XERNEAS_RAINBOW_CHARGE,
  XERNEAS_RAINBOW_IMPACT,
  XERNEAS_RAINBOW_LAUNCH,
  XERNEAS_RAINBOW_ORB,
  XERNEAS_RAINBOW_TRAILS
} from "./light"
import {
  NORMAL_IMPACT,
  NORMAL_LAUNCH,
  NORMAL_PELLET,
  NORMAL_TRAIL
} from "./normal"
import {
  type ChargePoint,
  createPixelProjectileRenderer,
  type PixelProjectileArt
} from "./pixel-projectile"
import {
  POISON_IMPACT,
  POISON_LAUNCH,
  POISON_SLUDGE,
  POISON_TRAIL
} from "./poison"
import {
  PSYCHIC_IMPACT,
  PSYCHIC_LAUNCH,
  PSYCHIC_ORB,
  PSYCHIC_TRAIL
} from "./psychic"
import { ROCK_BOULDER, ROCK_IMPACT, ROCK_LAUNCH, ROCK_TRAIL } from "./rock"
import { SOUND_IMPACT, SOUND_LAUNCH, SOUND_NOTE, SOUND_TRAILS } from "./sound"
import { STEEL_GEAR, STEEL_IMPACT, STEEL_LAUNCH, STEEL_TRAIL } from "./steel"
import type { ProjectileTelekinesis, ProjectileWobble } from "./trajectory"
import { WATER_DROPLET, WATER_IMPACT, WATER_LAUNCH, WATER_TRAIL } from "./water"

export { getAutoAttackArtScale } from "./art-scale"

type ProjectileRenderer = (
  projectile: GameObjects.Graphics,
  container: GameObjects.Container,
  scene: Phaser.Scene,
  scale: number,
  chargePoint?: ChargePoint
) => void

/** Every projectile draws its own launch, flight and impact, so no generic hit is added. */
const projectileArts: Record<AutoAttackProjectile, PixelProjectileArt> = {
  [AutoAttackProjectile.AMORPHOUS]: {
    head: AMORPHOUS_CELL,
    launch: AMORPHOUS_LAUNCH,
    impact: AMORPHOUS_IMPACT,
    trail: { art: AMORPHOUS_TRAIL, interval: 50, jitter: 4 }
  },
  [AutoAttackProjectile.ARTIFICIAL]: {
    head: ARTIFICIAL_LASER,
    bolt: ARTIFICIAL_DOTTED_LINE,
    launch: ARTIFICIAL_LAUNCH,
    impact: ARTIFICIAL_IMPACT,
    straight: true
  },
  [AutoAttackProjectile.BUG]: {
    head: BUG_BEE,
    launch: BUG_LAUNCH,
    impact: BUG_IMPACT,
    trail: { art: BUG_TRAIL, interval: 40, jitter: 4 }
  },
  [AutoAttackProjectile.DARK]: {
    head: DARK_ORB,
    launch: DARK_LAUNCH,
    impact: DARK_IMPACT,
    trail: { art: DARK_TRAIL, interval: 50, jitter: 3 }
  },
  [AutoAttackProjectile.DRAGON]: {
    head: DRAGON_ORB,
    launch: DRAGON_LAUNCH,
    impact: DRAGON_IMPACT,
    trail: {
      art: DRAGON_TRAIL,
      interval: 0,
      jitter: 8,
      helix: { pitch: 44, spacing: 5, back: DRAGON_TRAIL_BACK }
    }
  },
  [AutoAttackProjectile.DRAGON_GREEN]: {
    head: DRAGON_GREEN_ORB,
    launch: DRAGON_GREEN_LAUNCH,
    impact: DRAGON_GREEN_IMPACT,
    trail: {
      art: DRAGON_GREEN_TRAIL,
      interval: 0,
      jitter: 8,
      helix: { pitch: 44, spacing: 5, back: DRAGON_GREEN_TRAIL_BACK }
    }
  },
  [AutoAttackProjectile.ELECTRIC]: {
    head: ELECTRIC_SPARK,
    bolt: ELECTRIC_BOLT,
    launch: ELECTRIC_LAUNCH,
    impact: ELECTRIC_IMPACT
  },
  [AutoAttackProjectile.LIGHT]: {
    head: LIGHT_ORB,
    launch: LIGHT_LAUNCH,
    impact: LIGHT_IMPACT,
    trail: { art: LIGHT_TRAIL, interval: 28, jitter: 4 }
  },
  [AutoAttackProjectile.FAIRY]: {
    head: FAIRY_HEART,
    launch: FAIRY_LAUNCH,
    impact: FAIRY_IMPACT,
    trail: { art: FAIRY_TRAIL, interval: 50, jitter: 5 }
  },
  [AutoAttackProjectile.FIGHTING]: {
    head: FIGHTING_BALL,
    launch: FIGHTING_LAUNCH,
    impact: FIGHTING_IMPACT,
    trail: { art: FIGHTING_TRAIL, interval: 50, jitter: 3 }
  },
  [AutoAttackProjectile.FIRE]: {
    head: FIRE_BALL,
    launch: FIRE_LAUNCH,
    impact: FIRE_IMPACT,
    trail: { art: FIRE_TRAIL, interval: 35, jitter: 3 }
  },
  [AutoAttackProjectile.FLORA]: {
    head: FLORA_FLOWER,
    launch: FLORA_LAUNCH,
    impact: FLORA_IMPACT,
    trail: { art: FLORA_TRAIL, interval: 55, jitter: 4 }
  },
  [AutoAttackProjectile.FLYING]: {
    head: FLYING_TWISTER,
    launch: FLYING_LAUNCH,
    impact: FLYING_IMPACT,
    trail: { art: FLYING_TRAIL, interval: 40, jitter: 4 },
    // Wind blows straight at an even pace: no arc and no random aim offset.
    straight: true
  },
  [AutoAttackProjectile.FOSSIL]: {
    head: FOSSIL_SHELL,
    launch: FOSSIL_LAUNCH,
    impact: FOSSIL_IMPACT,
    trail: { art: FOSSIL_TRAIL, interval: 30, jitter: 3 }
  },
  [AutoAttackProjectile.GENESECT_LASER]: {
    beam: { art: GENESECT_LASER_BEAM },
    charge: GENESECT_LASER_CHARGE,
    // The mouth of the cannon on Genesect's helmet, steady through its Shoot pose.
    origin: {
      [Orientation.DOWN]: [0, -11],
      [Orientation.DOWNRIGHT]: [5, -12],
      [Orientation.RIGHT]: [7, -14],
      [Orientation.UPRIGHT]: [8, -14],
      [Orientation.UP]: [0, -14],
      [Orientation.UPLEFT]: [-8, -14],
      [Orientation.LEFT]: [-7, -14],
      [Orientation.DOWNLEFT]: [-5, -12]
    },
    launch: GENESECT_LASER_LAUNCH,
    impact: GENESECT_LASER_IMPACT,
    straight: true
  },
  [AutoAttackProjectile.GHOST]: {
    head: GHOST_SOUL,
    launch: GHOST_LAUNCH,
    impact: GHOST_IMPACT,
    // The weave already draws the wave: no sideways jitter on top of it.
    trail: { art: GHOST_TRAIL, interval: 50, jitter: 0 },
    wobble: { amplitude: 14, wavelength: 100, minPeriod: 200 }
  },
  [AutoAttackProjectile.GROUND]: {
    head: GROUND_MOUND,
    bolt: GROUND_FURROW,
    trail: { art: GROUND_DUST, interval: 60, jitter: 5 },
    launch: GROUND_LAUNCH,
    impact: GROUND_IMPACT,
    underground: true
  },
  [AutoAttackProjectile.GOURMET]: {
    head: GOURMET_COOKIE,
    launch: GOURMET_LAUNCH,
    impact: GOURMET_IMPACT,
    trail: { art: GOURMET_TRAIL, interval: 45, jitter: 3 }
  },
  [AutoAttackProjectile.GRASS]: {
    head: GRASS_LEAF,
    launch: GRASS_LAUNCH,
    impact: GRASS_IMPACT,
    trail: { art: GRASS_TRAIL, interval: 45, jitter: 3 }
  },
  [AutoAttackProjectile.ICE]: {
    head: ICE_FLAKE,
    launch: ICE_LAUNCH,
    impact: ICE_IMPACT,
    trail: { art: ICE_TRAIL, interval: 55, jitter: 3 }
  },
  [AutoAttackProjectile.NORMAL]: {
    head: NORMAL_PELLET,
    launch: NORMAL_LAUNCH,
    impact: NORMAL_IMPACT,
    trail: { art: NORMAL_TRAIL, interval: 45, jitter: 0 }
  },
  [AutoAttackProjectile.POISON]: {
    head: POISON_SLUDGE,
    launch: POISON_LAUNCH,
    impact: POISON_IMPACT,
    trail: { art: POISON_TRAIL, interval: 50, jitter: 3 }
  },
  [AutoAttackProjectile.PSYCHIC]: {
    head: PSYCHIC_ORB,
    launch: PSYCHIC_LAUNCH,
    impact: PSYCHIC_IMPACT,
    // Ripples are wide: space them out so they do not merge into a tube. Dropped at a fixed pace, they
    // pile up while the orb is held, then spread apart as it speeds up.
    trail: { art: PSYCHIC_TRAIL, interval: 60, jitter: 0 },
    telekinesis: { lift: 8, power: 3, hold: 0.3 }
  },
  [AutoAttackProjectile.ROCK]: {
    head: ROCK_BOULDER,
    launch: ROCK_LAUNCH,
    impact: ROCK_IMPACT,
    trail: { art: ROCK_TRAIL, interval: 45, jitter: 2 }
  },
  [AutoAttackProjectile.SOUND]: {
    head: SOUND_NOTE,
    launch: SOUND_LAUNCH,
    impact: SOUND_IMPACT,
    trail: { art: SOUND_TRAILS, interval: 60, jitter: 4 },
    // A note does not fall: no arc, which read as gravity; its even bob keeps the beat.
    straight: true
  },
  [AutoAttackProjectile.STEEL]: {
    head: STEEL_GEAR,
    launch: STEEL_LAUNCH,
    impact: STEEL_IMPACT,
    trail: { art: STEEL_TRAIL, interval: 35, jitter: 3 }
  },
  [AutoAttackProjectile.WATER]: {
    head: WATER_DROPLET,
    launch: WATER_LAUNCH,
    impact: WATER_IMPACT,
    // Fewer, heavier drops than the electric sparks.
    trail: { art: WATER_TRAIL, interval: 40, jitter: 3 }
  },
  [AutoAttackProjectile.XERNEAS_RAINBOW]: {
    head: XERNEAS_RAINBOW_ORB,
    launch: XERNEAS_RAINBOW_LAUNCH,
    impact: XERNEAS_RAINBOW_IMPACT,
    // Its antlers shine through the wind-up, until the orb leaves them.
    charge: XERNEAS_RAINBOW_CHARGE,
    // The LIGHT glints, each in the next antler color, one per frame: sparser, they read as scattered dots.
    trail: { art: XERNEAS_RAINBOW_TRAILS, interval: 16, jitter: 4 },
    // Light shines straight from the antlers: an arc read as a juggling ball.
    straight: true,
    // The middle of the colored antler segments in the lunge pose of its Attack (frames 3 to 8, the shot
    // at frame 5).
    origin: {
      [Orientation.DOWN]: [0, -27],
      [Orientation.DOWNRIGHT]: [3, -25],
      [Orientation.RIGHT]: [-1, -27],
      [Orientation.UPRIGHT]: [7, -25],
      [Orientation.UP]: [0, -22],
      [Orientation.UPLEFT]: [-7, -25],
      [Orientation.LEFT]: [1, -27],
      [Orientation.DOWNLEFT]: [-3, -25]
    }
  },
  [AutoAttackProjectile.XURKITREE_SPARK]: {
    head: XURKITREE_SPARK_BALL,
    bolt: XURKITREE_SPARK_BOLT,
    launch: XURKITREE_SPARK_LAUNCH,
    impact: XURKITREE_SPARK_IMPACT,
    // A discharge has no weight: on the arc, the ball hung in the air and dropped onto the target.
    straight: true,
    // The middle of its head once it lunges, a frame after the shot: read from its body in the wind-up pose
    // still shown at the shot (frame 3 of its Shoot), since a ball left where its head was floats behind it.
    origin: {
      [Orientation.DOWN]: [1, 7],
      [Orientation.DOWNRIGHT]: [8, 3],
      [Orientation.RIGHT]: [12, -1],
      [Orientation.UPRIGHT]: [10, -4],
      [Orientation.UP]: [-1, -9],
      [Orientation.UPLEFT]: [-10, -4],
      [Orientation.LEFT]: [-12, -1],
      [Orientation.DOWNLEFT]: [-8, 3]
    }
  }
}

const projectileRenderers = new Map<AutoAttackProjectile, ProjectileRenderer>()

function getProjectileRenderer(projectile: AutoAttackProjectile) {
  let renderer = projectileRenderers.get(projectile)
  if (!renderer) {
    renderer = createPixelProjectileRenderer(projectileArts[projectile])
    projectileRenderers.set(projectile, renderer)
  }
  return renderer
}

/** Whether the projectile flies straight at its target instead of along an arc with a random aim offset. */
export function autoAttackProjectileFliesStraight(
  projectile: AutoAttackProjectile
) {
  const art = projectileArts[projectile]
  return (
    art.straight === true ||
    art.underground === true ||
    art.telekinesis !== undefined
  )
}

/** The telekinetic throw of a projectile that is held up, then thrown at its target, speeding up. */
export function getAutoAttackProjectileTelekinesis(
  projectile: AutoAttackProjectile
): ProjectileTelekinesis | undefined {
  return projectileArts[projectile].telekinesis
}

/**
 * The weightless weave of a projectile that floats to its target, for a flight of `duration` ms: the side
 * of its first sway is picked at random, and a short flight draws fewer waves so it never jitters.
 */
export function getAutoAttackProjectileWobble(
  projectile: AutoAttackProjectile,
  duration: number
): ProjectileWobble | undefined {
  const wobble = projectileArts[projectile].wobble
  return (
    wobble && {
      amplitude: wobble.amplitude,
      wavelength: wobble.wavelength,
      side: Math.random() < 0.5 ? 1 : -1,
      maxWaves: duration / wobble.minPeriod
    }
  )
}

/** The part of its caster that fires the projectile: see `PixelProjectileArt.origin`. */
export function getAutoAttackProjectileOrigin(
  projectile: AutoAttackProjectile
) {
  return projectileArts[projectile].origin
}

/** Whether the projectile travels along the ground, from the caster's feet to the target's. */
export function autoAttackProjectileTravelsUnderground(
  projectile: AutoAttackProjectile
) {
  return projectileArts[projectile].underground === true
}

export function createAutoAttackProjectile(
  scene: Phaser.Scene,
  projectile: AutoAttackProjectile,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number,
  /** Screen px per art pixel, a whole number: see `getAutoAttackArtScale`. */
  scale = ART_SCALE,
  /** For a projectile with an `origin`, where that part of the caster is this frame. */
  chargePoint?: ChargePoint
): GameObjects.Container {
  const drawProjectile = getProjectileRenderer(projectile)

  const container = scene.add
    .container()
    .setPosition(startX, startY)
    .setRotation(Math.atan2(targetY - startY, targetX - startX))
    .setDepth(
      projectileArts[projectile].underground
        ? DEPTH.HIT_FX_BELOW_POKEMON
        : DEPTH.PROJECTILE
    )
    .setVisible(false)
  const graphics = scene.add.graphics()
  container.add(graphics)

  drawProjectile(graphics, container, scene, scale, chargePoint)
  return container
}
