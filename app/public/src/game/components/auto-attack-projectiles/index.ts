import type Phaser from "phaser"
import type { GameObjects } from "phaser"
import { AttackSprite } from "../../../../../types/Animation"
import { DEPTH } from "../../depths"
import { drawMareepFamilyProjectile } from "./mareep-family"
import { drawMarillFamilyProjectile } from "./marill-family"
import { drawSquirtleFamilyProjectile } from "./squirtle-family"

type ProjectileRenderer = (
  projectile: GameObjects.Graphics,
  container: GameObjects.Container,
  scene: Phaser.Scene
) => void

const projectileRenderers: Partial<Record<AttackSprite, ProjectileRenderer>> = {
  [AttackSprite.MAREEP_RANGE]: drawMareepFamilyProjectile,
  [AttackSprite.MARILL_RANGE]: drawMarillFamilyProjectile,
  [AttackSprite.SQUIRTLE_RANGE]: drawSquirtleFamilyProjectile
}

export function getAutoAttackProjectileRotation(
  attackSprite: AttackSprite,
  startX: number,
  startY: number,
  targetX: number,
  targetY: number
): number | undefined {
  if (attackSprite !== AttackSprite.FIRE_RANGE) return

  // The flame trail points up when its rotation is zero, opposite its travel direction.
  return Math.atan2(targetY - startY, targetX - startX) - Math.PI / 2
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
