import type Phaser from "phaser"
import type { GameObjects } from "phaser"
import { AttackSprite } from "../../../../../types/Animation"
import { DEPTH } from "../../depths"
import { BUG_BEE, BUG_IMPACT, BUG_LAUNCH, BUG_TRAIL } from "./bug"
import { DARK_IMPACT, DARK_LAUNCH, DARK_ORB, DARK_TRAIL } from "./dark"
import {
  DRAGON_GREEN_IMPACT,
  DRAGON_GREEN_LAUNCH,
  DRAGON_GREEN_ORB,
  DRAGON_GREEN_TRAIL,
  DRAGON_IMPACT,
  DRAGON_LAUNCH,
  DRAGON_ORB,
  DRAGON_TRAIL
} from "./dragon"
import {
  ELECTRIC_IMPACT,
  ELECTRIC_LAUNCH,
  ELECTRIC_SPARK,
  ELECTRIC_TRAIL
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
  FLYING_GUST,
  FLYING_IMPACT,
  FLYING_LAUNCH,
  FLYING_TRAIL
} from "./flying"
import { GHOST_IMPACT, GHOST_LAUNCH, GHOST_SPIRIT, GHOST_TRAIL } from "./ghost"
import { GRASS_IMPACT, GRASS_LAUNCH, GRASS_LEAF, GRASS_TRAIL } from "./grass"
import { ICE_FLAKE, ICE_IMPACT, ICE_LAUNCH, ICE_TRAIL } from "./ice"
import {
  NORMAL_IMPACT,
  NORMAL_LAUNCH,
  NORMAL_PELLET,
  NORMAL_TRAIL
} from "./normal"
import { createPixelProjectileRenderer } from "./pixel-projectile"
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
import { SOUND_IMPACT, SOUND_LAUNCH, SOUND_NOTE, SOUND_TRAIL } from "./sound"
import { STEEL_GEAR, STEEL_IMPACT, STEEL_LAUNCH, STEEL_TRAIL } from "./steel"
import { WATER_DROPLET, WATER_IMPACT, WATER_LAUNCH, WATER_TRAIL } from "./water"

type ProjectileRenderer = (
  projectile: GameObjects.Graphics,
  container: GameObjects.Container,
  scene: Phaser.Scene
) => void

const projectileRenderers: Partial<Record<AttackSprite, ProjectileRenderer>> = {
  [AttackSprite.BUG_RANGE]: createPixelProjectileRenderer({
    head: BUG_BEE,
    trail: BUG_TRAIL,
    launch: BUG_LAUNCH,
    impact: BUG_IMPACT,
    trailInterval: 40,
    trailJitter: 4
  }),
  [AttackSprite.DARK_RANGE]: createPixelProjectileRenderer({
    head: DARK_ORB,
    trail: DARK_TRAIL,
    launch: DARK_LAUNCH,
    impact: DARK_IMPACT,
    trailInterval: 50,
    trailJitter: 3
  }),
  [AttackSprite.DRAGON_RANGE]: createPixelProjectileRenderer({
    head: DRAGON_ORB,
    trail: DRAGON_TRAIL,
    launch: DRAGON_LAUNCH,
    impact: DRAGON_IMPACT,
    trailInterval: 45,
    trailJitter: 4
  }),
  [AttackSprite.DRAGON_GREEN_RANGE]: createPixelProjectileRenderer({
    head: DRAGON_GREEN_ORB,
    trail: DRAGON_GREEN_TRAIL,
    launch: DRAGON_GREEN_LAUNCH,
    impact: DRAGON_GREEN_IMPACT,
    trailInterval: 45,
    trailJitter: 4
  }),
  [AttackSprite.ELECTRIC_RANGE]: createPixelProjectileRenderer({
    head: ELECTRIC_SPARK,
    trail: ELECTRIC_TRAIL,
    launch: ELECTRIC_LAUNCH,
    impact: ELECTRIC_IMPACT,
    trailInterval: 28,
    trailJitter: 4
  }),
  [AttackSprite.FAIRY_RANGE]: createPixelProjectileRenderer({
    head: FAIRY_HEART,
    trail: FAIRY_TRAIL,
    launch: FAIRY_LAUNCH,
    impact: FAIRY_IMPACT,
    trailInterval: 50,
    trailJitter: 5
  }),
  [AttackSprite.FIGHTING_RANGE]: createPixelProjectileRenderer({
    head: FIGHTING_BALL,
    trail: FIGHTING_TRAIL,
    launch: FIGHTING_LAUNCH,
    impact: FIGHTING_IMPACT,
    trailInterval: 50,
    trailJitter: 3
  }),
  [AttackSprite.FIRE_RANGE]: createPixelProjectileRenderer({
    head: FIRE_BALL,
    trail: FIRE_TRAIL,
    launch: FIRE_LAUNCH,
    impact: FIRE_IMPACT,
    trailInterval: 35,
    trailJitter: 3
  }),
  [AttackSprite.FLORA_RANGE]: createPixelProjectileRenderer({
    head: FLORA_FLOWER,
    trail: FLORA_TRAIL,
    launch: FLORA_LAUNCH,
    impact: FLORA_IMPACT,
    trailInterval: 55,
    trailJitter: 4
  }),
  [AttackSprite.FLYING_RANGE]: createPixelProjectileRenderer({
    head: FLYING_GUST,
    trail: FLYING_TRAIL,
    launch: FLYING_LAUNCH,
    impact: FLYING_IMPACT,
    trailInterval: 50,
    trailJitter: 4
  }),
  [AttackSprite.GHOST_RANGE]: createPixelProjectileRenderer({
    head: GHOST_SPIRIT,
    trail: GHOST_TRAIL,
    launch: GHOST_LAUNCH,
    impact: GHOST_IMPACT,
    trailInterval: 50,
    trailJitter: 3
  }),
  [AttackSprite.GRASS_RANGE]: createPixelProjectileRenderer({
    head: GRASS_LEAF,
    trail: GRASS_TRAIL,
    launch: GRASS_LAUNCH,
    impact: GRASS_IMPACT,
    trailInterval: 45,
    trailJitter: 3
  }),
  [AttackSprite.ICE_RANGE]: createPixelProjectileRenderer({
    head: ICE_FLAKE,
    trail: ICE_TRAIL,
    launch: ICE_LAUNCH,
    impact: ICE_IMPACT,
    trailInterval: 55,
    trailJitter: 3
  }),
  [AttackSprite.NORMAL_RANGE]: createPixelProjectileRenderer({
    head: NORMAL_PELLET,
    trail: NORMAL_TRAIL,
    launch: NORMAL_LAUNCH,
    impact: NORMAL_IMPACT,
    trailInterval: 45,
    trailJitter: 0
  }),
  [AttackSprite.POISON_RANGE]: createPixelProjectileRenderer({
    head: POISON_SLUDGE,
    trail: POISON_TRAIL,
    launch: POISON_LAUNCH,
    impact: POISON_IMPACT,
    trailInterval: 50,
    trailJitter: 3
  }),
  [AttackSprite.PSYCHIC_RANGE]: createPixelProjectileRenderer({
    head: PSYCHIC_ORB,
    trail: PSYCHIC_TRAIL,
    launch: PSYCHIC_LAUNCH,
    impact: PSYCHIC_IMPACT,
    // Ripples are wide: space them out so they do not merge into a tube.
    trailInterval: 60,
    trailJitter: 0
  }),
  [AttackSprite.ROCK_RANGE]: createPixelProjectileRenderer({
    head: ROCK_BOULDER,
    trail: ROCK_TRAIL,
    launch: ROCK_LAUNCH,
    impact: ROCK_IMPACT,
    trailInterval: 45,
    trailJitter: 2
  }),
  [AttackSprite.SOUND_RANGE]: createPixelProjectileRenderer({
    head: SOUND_NOTE,
    trail: SOUND_TRAIL,
    launch: SOUND_LAUNCH,
    impact: SOUND_IMPACT,
    trailInterval: 60,
    trailJitter: 4
  }),
  [AttackSprite.STEEL_RANGE]: createPixelProjectileRenderer({
    head: STEEL_GEAR,
    trail: STEEL_TRAIL,
    launch: STEEL_LAUNCH,
    impact: STEEL_IMPACT,
    trailInterval: 35,
    trailJitter: 3
  }),
  [AttackSprite.WATER_RANGE]: createPixelProjectileRenderer({
    head: WATER_DROPLET,
    trail: WATER_TRAIL,
    launch: WATER_LAUNCH,
    impact: WATER_IMPACT,
    // Fewer, heavier drops than the electric sparks.
    trailInterval: 40,
    trailJitter: 3
  })
}

/** Projectiles that draw their own impact burst, so the generic hit sprite is skipped. */
const projectilesWithOwnImpact = new Set<AttackSprite>([
  AttackSprite.BUG_RANGE,
  AttackSprite.DARK_RANGE,
  AttackSprite.DRAGON_RANGE,
  AttackSprite.DRAGON_GREEN_RANGE,
  AttackSprite.ELECTRIC_RANGE,
  AttackSprite.FAIRY_RANGE,
  AttackSprite.FIGHTING_RANGE,
  AttackSprite.FIRE_RANGE,
  AttackSprite.FLORA_RANGE,
  AttackSprite.FLYING_RANGE,
  AttackSprite.GHOST_RANGE,
  AttackSprite.GRASS_RANGE,
  AttackSprite.ICE_RANGE,
  AttackSprite.NORMAL_RANGE,
  AttackSprite.POISON_RANGE,
  AttackSprite.PSYCHIC_RANGE,
  AttackSprite.ROCK_RANGE,
  AttackSprite.SOUND_RANGE,
  AttackSprite.STEEL_RANGE,
  AttackSprite.WATER_RANGE
])

export function autoAttackProjectileOwnsImpact(attackSprite: AttackSprite) {
  return projectilesWithOwnImpact.has(attackSprite)
}

export function createAutoAttackProjectile(
  scene: Phaser.Scene,
  attackSprite: AttackSprite,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number
): GameObjects.Container | undefined {
  const drawProjectile = projectileRenderers[attackSprite]
  if (!drawProjectile) return

  const projectile = scene.add
    .container()
    .setPosition(startX, startY)
    .setRotation(Math.atan2(targetY - startY, targetX - startX))
    .setDepth(DEPTH.PROJECTILE)
    .setVisible(false)
  const graphics = scene.add.graphics()
  projectile.add(graphics)

  drawProjectile(graphics, projectile, scene)
  return projectile
}
