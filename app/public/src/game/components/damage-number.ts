import Phaser, { GameObjects } from "phaser"
import type { DamageMessage } from "../../../../types/interfaces/DamageMessage"
import { DEPTH } from "../depths"

// A number pops with the hit, then shrinks and leaves: it must not cover the hits that follow.
const SHRINK_DURATION = 120
const FADE_DELAY = 500
const FADE_DURATION = 200
const LIFETIME = FADE_DELAY + FADE_DURATION
/** How long a critical hit stays still before it rises. */
const CRIT_HOLD = 400
/** Font sizes in px. All amounts have the same size, so that only a critical hit stands out. */
const HIT_SIZE = { pop: 40, rest: 20 }
const CRIT_SIZE = { pop: 50, rest: 30 }
/** The interface's font in extra bold. Loaded by the LoadingManager, like the icon. */
export const NUMBER_FONT = "JostExtraBold"
export const CRIT_ICON = "icon-crit"
const EFFECT_ICON_SIZE = 16
const OUTLINE_COLOR = "#1a1423"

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
}

// Damage stays between the target's head and the life bar of the unit behind. The right side keeps
// closer to the center because of the items. The two sides are just far enough apart for two hits
// that land together to separate once they have shrunk.
const HIT_PATHS: Record<"left" | "right", NumberPath> = {
  left: { x: -26, y: -30, sideways: -10, rise: 19, motion: "arc" },
  right: { x: 8, y: -30, sideways: 11, rise: 19, motion: "arc" }
}
/** A critical hit takes the middle. It is slightly to the left, to spare the items. */
const CRIT_PATH: NumberPath = {
  x: -6,
  y: -32,
  sideways: 0,
  rise: 20,
  motion: "hold"
}
// Allies show no damage, so a heal or a shield has the space above the head for itself. Lower, on the
// body, the gray of a shield is lost on a gray Pokemon.
const HEAL_PATH: NumberPath = {
  x: 0,
  y: -30,
  sideways: 0,
  rise: 20,
  motion: "rise"
}

type NumberConfig = {
  /** Center of the unit's cell. */
  x: number
  y: number
  /** Species of the author, or board effect. Only board effects have an icon. */
  index: string
}

type DamageByType = Pick<
  DamageMessage,
  "physicalDamage" | "specialDamage" | "trueDamage"
>

/** Side of the last damage number of each target: the next one goes to the other side. */
const lastSides = new WeakMap<object, "left" | "right">()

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
    return displayNumber(scene, { ...config, amount, color, crit }, CRIT_PATH)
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
    index,
    crit = false
  }: NumberConfig & { amount: number; color: string; crit?: boolean },
  path: NumberPath
) {
  // A damage can arrive while the scene shuts down.
  if (!scene.sys.displayList) return undefined

  const { LINEAR } = Phaser.Textures.FilterMode
  const size = crit ? CRIT_SIZE : HIT_SIZE
  // Drawn at its largest size, then reduced. The smoothing keeps its strokes: the game has none by default.
  const text = new GameObjects.Text(scene, 0, 0, amount.toFixed(0), {
    fontSize: `${size.pop}px`,
    fontFamily: `${NUMBER_FONT}, sans-serif`,
    color,
    strokeThickness: 7,
    stroke: OUTLINE_COLOR
  })
  text.setOrigin(0.5).setScale(size.rest / size.pop)
  text.texture.setFilter(LINEAR)
  const children: (GameObjects.Image | GameObjects.Text)[] = [text]

  const iconKey = crit ? CRIT_ICON : `effect-${index}`
  if (scene.textures.exists(iconKey)) {
    const icon = new GameObjects.Image(scene, 0, 0, iconKey)
    if (!crit) {
      // effect icons are monochrome svgs: recolor them to match the damage type
      icon
        .setDisplaySize(EFFECT_ICON_SIZE, EFFECT_ICON_SIZE)
        .setTint(Number.parseInt(color.slice(1), 16))
        .setTintMode(Phaser.TintModes.FILL)
        .texture.setFilter(LINEAR)
    }
    // Side by side, centered together. The text has a margin, so they overlap a little.
    const gap = -4
    icon.x = -(text.displayWidth + gap) / 2
    text.x = (icon.displayWidth + gap) / 2
    children.unshift(icon)
  }

  // At scale 1, the number has its size at rest.
  // A container ignores its children's depths and draws them in order: only its own depth counts.
  const container = scene.add
    .container(x + path.x, y + path.y, children)
    .setDepth(DEPTH.DAMAGE_TEXT)
    .setScale(size.pop / size.rest)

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
      value: 1,
      duration: SHRINK_DURATION,
      ease: "Quad.easeOut"
    },
    alpha: { value: 0, delay: FADE_DELAY, duration: FADE_DURATION },
    onComplete: () => container.destroy()
  })
  return container
}
