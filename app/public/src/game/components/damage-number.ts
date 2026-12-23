import Phaser, { GameObjects } from "phaser"
import type { DamageMessage } from "../../../../types/interfaces/DamageMessage"
import { DEPTH } from "../depths"

// A number pops with the hit, then shrinks and leaves: it must not cover the hits that follow.
const POP_SCALE = 1.2
const REST_SCALE = 0.7
const SHRINK_DURATION = 120
const FADE_DELAY = 500
const FADE_DURATION = 200
const LIFETIME = FADE_DELAY + FADE_DURATION
/** How long a critical hit stays still before it rises. */
const CRIT_HOLD = 400
/** Takes the place of the portrait on a critical hit. Loaded by the LoadingManager. */
export const CRIT_ICON = "icon-crit"

// should be the same than the css variables, but phaser cant use them
const PHYSICAL_COLOR = "#e76e55" // var(--color-physical)
const SPECIAL_COLOR = "#5f9ff9" // var(--color-special)
const TRUE_COLOR = "#f7d51d" // var(--color-true)

/** Path of a number, in px from the center of its unit's cell: where it starts, then how far it goes. */
type NumberPath = {
  x: number
  y: number
  sideways: number
  rise: number
  /** arc: rises, then comes back down. rise: goes up slowly. hold: stays still, then goes up. */
  motion: "arc" | "rise" | "hold"
  scale: number
}

// Damage stays between the target's head and the life bar of the unit behind. The right side keeps
// closer to the center because of the items. The two sides are just far enough apart for two hits
// that land together to separate once they have shrunk.
const HIT_PATHS: Record<"left" | "right", NumberPath> = {
  left: { x: -26, y: -30, sideways: -10, rise: 19, motion: "arc", scale: 1 },
  right: { x: 8, y: -30, sideways: 11, rise: 19, motion: "arc", scale: 1 }
}
/** A critical hit takes the middle. It is slightly to the left, to spare the items. */
const CRIT_PATH: NumberPath = {
  x: -6,
  y: -32,
  sideways: 0,
  rise: 20,
  motion: "hold",
  scale: 1.3
}
// Allies show no damage, so a heal or a shield has the space above the head for itself. Lower, on the
// body, the gray of a shield is lost on a gray Pokemon.
const HEAL_PATH: NumberPath = {
  x: 0,
  y: -30,
  sideways: 0,
  rise: 20,
  motion: "rise",
  scale: 1
}

type NumberConfig = {
  /** Center of the unit's cell. */
  x: number
  y: number
  /** Portrait of the author, or icon of the effect. */
  textureKey: string
  isEffectIcon?: boolean
}

type DamageByType = Pick<
  DamageMessage,
  "physicalDamage" | "specialDamage" | "trueDamage"
>

/** Side of the last damage number of each target: the next one goes to the other side. */
const lastSides = new WeakMap<object, "left" | "right">()

function getFontSize(amount: number) {
  if (amount < 10) return "20px"
  if (amount < 20) return "25px"
  if (amount < 30) return "30px"
  if (amount < 50) return "35px"
  return "40px"
}

/**
 * Shows the damage of an attack above its target: one number, the total, in the color of the damage
 * type that dealt the most. Numbers go left and right in turn, so that a hit does not cover the
 * previous one, and a critical hit takes the middle. Shared by the battle and the sprite viewer.
 */
export function displayDamageNumber(
  scene: Phaser.Scene,
  {
    target,
    damage: { physicalDamage, specialDamage, trueDamage },
    crit,
    ...config
  }: NumberConfig & {
    target: object | undefined
    damage: DamageByType
    crit: boolean
  }
) {
  const amount = physicalDamage + specialDamage + trueDamage
  if (!amount) return undefined // the replays of older versions have other fields

  const most = Math.max(physicalDamage, specialDamage, trueDamage)
  const color =
    most === physicalDamage
      ? PHYSICAL_COLOR
      : most === specialDamage
        ? SPECIAL_COLOR
        : TRUE_COLOR
  if (crit) {
    return displayNumber(
      scene,
      { ...config, amount, color, textureKey: CRIT_ICON, isEffectIcon: false },
      CRIT_PATH
    )
  }
  const side = target && lastSides.get(target) === "left" ? "right" : "left"
  if (target) lastSides.set(target, side)
  return displayNumber(scene, { ...config, amount, color }, HIT_PATHS[side])
}

/** Shows a heal or a shield above the unit that receives it. */
export function displayHealNumber(
  scene: Phaser.Scene,
  config: NumberConfig & { amount: number; color: string }
) {
  return displayNumber(scene, config, HEAL_PATH)
}

function displayNumber(
  scene: Phaser.Scene,
  {
    x,
    y,
    amount,
    color,
    textureKey,
    isEffectIcon = false
  }: NumberConfig & { amount: number; color: string },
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
    } else if (textureKey === CRIT_ICON) {
      image.setPosition(-5, (text.height - image.height) / 2)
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
    .setScale(POP_SCALE * path.scale)

  const top = container.y - path.rise
  const rise = {
    arc: {
      value: top,
      duration: LIFETIME / 2,
      ease: "Quad.easeOut",
      yoyo: true
    },
    rise: { value: top, duration: LIFETIME },
    hold: {
      value: top,
      delay: CRIT_HOLD,
      duration: LIFETIME - CRIT_HOLD,
      ease: "Quad.easeIn"
    }
  }[path.motion]
  scene.tweens.add({
    targets: container,
    ease: "Linear",
    duration: LIFETIME,
    x: container.x + path.sideways,
    y: rise,
    scale: {
      value: REST_SCALE * path.scale,
      duration: SHRINK_DURATION,
      ease: "Quad.easeOut"
    },
    alpha: { value: 0, delay: FADE_DELAY, duration: FADE_DURATION },
    onComplete: () => container.destroy()
  })
  return container
}
