import Phaser, { GameObjects } from "phaser"
import { DEPTH } from "../depths"

// A number pops with the hit, then shrinks and leaves: it must not cover the hits that follow.
const POP_SCALE = 1.2
const REST_SCALE = 0.7
const SHRINK_DURATION = 120
const FADE_DELAY = 500
const FADE_DURATION = 200
const LIFETIME = FADE_DELAY + FADE_DURATION

/** Path of a number, in px from the center of its unit's cell: where it starts, then how far it goes. */
type NumberPath = {
  x: number
  y: number
  sideways: number
  rise: number
  /** Comes back down after rising, in a small arc. */
  falls: boolean
}

// Damage stays between the target's head and the life bar of the unit behind. The right side keeps
// closer to the center because of the items. The two sides are just far enough apart for the numbers
// of an attack that deals two damage types to separate once they have shrunk.
const DAMAGE_PATHS: Record<"left" | "right", NumberPath> = {
  left: { x: -26, y: -30, sideways: -10, rise: 19, falls: true },
  right: { x: 8, y: -30, sideways: 11, rise: 19, falls: true }
}
// Allies show no damage, so a heal or a shield has the space above the head for itself. Lower, on the
// body, the gray of a shield is lost on a gray Pokemon.
const HEAL_PATH: NumberPath = {
  x: 0,
  y: -30,
  sideways: 0,
  rise: 20,
  falls: false
}

/** Side of the last damage number of each target: the next one goes to the other side. */
const lastSides = new WeakMap<object, "left" | "right">()

type NumberConfig = {
  /** Center of the unit's cell. */
  x: number
  y: number
  amount: number
  color: string
  /** Portrait of the author, or icon of the effect. */
  textureKey: string
  isEffectIcon?: boolean
}

function getFontSize(amount: number) {
  if (amount < 10) return "20px"
  if (amount < 20) return "25px"
  if (amount < 30) return "30px"
  if (amount < 50) return "35px"
  return "40px"
}

/**
 * Shows a damage above its target, on the left and on the right in turn so that a hit does not cover
 * the previous one. Shared by the battle and the sprite viewer.
 */
export function displayDamageNumber(
  scene: Phaser.Scene,
  { target, ...config }: NumberConfig & { target: object | undefined }
) {
  const side = target && lastSides.get(target) === "left" ? "right" : "left"
  if (target) lastSides.set(target, side)
  return displayNumber(scene, config, DAMAGE_PATHS[side])
}

/** Shows a heal or a shield above the unit that receives it. */
export function displayHealNumber(scene: Phaser.Scene, config: NumberConfig) {
  return displayNumber(scene, config, HEAL_PATH)
}

function displayNumber(
  scene: Phaser.Scene,
  { x, y, amount, color, textureKey, isEffectIcon = false }: NumberConfig,
  path: NumberPath
) {
  // A damage can arrive while the scene shuts down.
  if (!scene.sys.displayList) return undefined

  const text = new GameObjects.Text(scene, 25, 0, amount.toFixed(0), {
    fontSize: getFontSize(amount),
    fontFamily: "Verdana",
    color,
    align: "center",
    strokeThickness: 2,
    stroke: "#000"
  })
  const children: (GameObjects.Image | GameObjects.Text)[] = [text]

  if (scene.textures.exists(textureKey)) {
    const image = new GameObjects.Image(scene, 0, 0, textureKey)
    image.setOrigin(0, 0)
    if (isEffectIcon) {
      // effect icons are monochrome svgs that rasterize much larger than a
      // portrait, so clamp the size and recolor them to match the damage type
      image
        .setDisplaySize(24, 24)
        .setTint(Number.parseInt(color.slice(1), 16))
        .setTintMode(Phaser.TintModes.FILL)
    } else {
      image.setScale(0.5)
    }
    children.unshift(image)
  }

  // Centered on the container, so that the number shrinks in place.
  const centerX = (text.x + text.width) / 2
  const centerY = text.height / 2
  for (const child of children) {
    child.setPosition(child.x - centerX, child.y - centerY)
  }

  // A container ignores its children's depths and draws them in order: only its own depth counts.
  const container = scene.add
    .container(x + path.x, y + path.y, children)
    .setDepth(DEPTH.DAMAGE_TEXT)
    .setScale(POP_SCALE)

  scene.tweens.add({
    targets: container,
    ease: "Linear",
    duration: LIFETIME,
    x: container.x + path.sideways,
    y: path.falls
      ? {
          value: container.y - path.rise,
          duration: LIFETIME / 2,
          ease: "Quad.easeOut",
          yoyo: true
        }
      : container.y - path.rise,
    scale: {
      value: REST_SCALE,
      duration: SHRINK_DURATION,
      ease: "Quad.easeOut"
    },
    alpha: { value: 0, delay: FADE_DELAY, duration: FADE_DURATION },
    onComplete: () => container.destroy()
  })
  return container
}
