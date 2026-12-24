import Phaser, { GameObjects } from "phaser"
import { HealType } from "../../../../types/enum/Game"
import type { DamageMessage } from "../../../../types/interfaces/DamageMessage"
import { DEPTH } from "../depths"
import {
  ART_SCALE,
  alignPixelCenter
} from "./auto-attack-projectiles/art-scale"
import { getEffectIconKey, OUTLINE_COLOR } from "./effect-icons"
import {
  DIGITS,
  ensurePixelFont,
  type PixelFont,
  SMALL_CHARACTERS
} from "./pixel-font"

// A number pops with the hit, then shrinks and leaves: it must not cover the hits that follow.
const SHRINK_DURATION = 120
const FADE_DURATION = 200
const LIFETIME = 700
/** How long a critical hit stays still before it rises. */
const CRIT_HOLD = 400
/** In screen px per art px with a pixel font: 2 is the grid of the Pokemon. Otherwise in px. */
type PopupSize = { pop: number; rest: number; pixelFont?: PixelFont }
// Whole numbers only with a pixel font, as another scale draws uneven pixels.
/** All amounts have the same size, so that only a critical hit stands out. */
const HIT_SIZE: PopupSize = { pop: 4, rest: 2, pixelFont: DIGITS }
const CRIT_SIZE: PopupSize = { pop: 5, rest: 3, pixelFont: DIGITS }
const WORD_SIZE: PopupSize = { pop: 3, rest: 2, pixelFont: SMALL_CHARACTERS }
/** Not a pixel font: an ability name can be in any language. As tall as a word. */
const TEXT_SIZE: PopupSize = { pop: 24, rest: 16 }
const TEXT_OUTLINE = 4
/** The interface's font in extra bold. Loaded by the LoadingManager, like the icon. */
export const COMBAT_FONT = "JostExtraBold"
export const CRIT_ICON = "icon-crit"

// should be the same than the css variables, but phaser cant use them
const PHYSICAL_COLOR = "#e76e55" // var(--color-physical)
const SPECIAL_COLOR = "#5f9ff9" // var(--color-special)
const TRUE_COLOR = "#f7d51d" // var(--color-true)
const HEAL_COLOR = "#92cc41"
const SHIELD_COLOR = "#8d8d8d"

type PopupIcon = {
  key: string
  /** Scale at rest. */
  scale: number
  /** Follows the label instead of coming before it. */
  after?: boolean
  /** Space in px between the label and the icon. By default they overlap a little: the label has a margin. */
  gap?: number
}

/** Path of a number or a text, in px from the center of its unit's cell: where it starts, then how far it goes. */
type NumberPath = {
  x: number
  y: number
  sideways: number
  /** Negative to go down. */
  rise: number
  /**
   * arc: rises, then comes back down. rise: goes up slowly. hold: stays still, then goes up.
   * glide: moves fast, then slows down.
   */
  motion: "arc" | "rise" | "hold" | "glide"
  size: PopupSize
}

// Damage stays between the target's head and the life bar of the unit behind. The right side keeps
// closer to the center because of the items. The two sides are just far enough apart for two hits
// that land together to separate once they have shrunk.
const HIT_PATHS: Record<"left" | "right", NumberPath> = {
  left: {
    x: -26,
    y: -30,
    sideways: -10,
    rise: 19,
    motion: "arc",
    size: HIT_SIZE
  },
  right: {
    x: 8,
    y: -30,
    sideways: 11,
    rise: 19,
    motion: "arc",
    size: HIT_SIZE
  }
}
/** A critical hit takes the middle. It is slightly to the left, to spare the items. */
const CRIT_PATH: NumberPath = {
  x: -6,
  y: -32,
  sideways: 0,
  rise: 20,
  motion: "hold",
  size: CRIT_SIZE
}
// Allies show no damage, so heals and shields have the space around the head for themselves. An ability
// often gives both at once: the shield is always higher and more to the right, so that the two never
// read as one number.
/** A heal goes up from the body. It leaves its place fast, so that the next heal comes under it. */
const HEAL_PATH: NumberPath = {
  x: -20,
  y: -12,
  sideways: 0,
  rise: 28,
  motion: "glide",
  size: HIT_SIZE
}
/** A shield comes down on its unit. It stops above the body: its gray is lost on a gray Pokemon. */
const SHIELD_PATH: NumberPath = {
  x: 18,
  y: -54,
  sideways: 0,
  rise: -8,
  motion: "glide",
  size: HIT_SIZE
}

/** A text stays on the body, just under the numbers: its unit often shows both. */
const TEXT_PATH: NumberPath = {
  x: 0,
  y: -4,
  sideways: 0,
  rise: 8,
  motion: "rise",
  size: TEXT_SIZE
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
    const { x, y } = config
    return displayPopup(
      scene,
      {
        x,
        y,
        label: amount.toFixed(0),
        color,
        icon: { key: CRIT_ICON, scale: 1 }
      },
      CRIT_PATH
    )
  }
  const side = target && lastSides.get(target) === "left" ? "right" : "left"
  if (target) lastSides.set(target, side)
  return displayNumber(
    scene,
    { ...config, label: amount.toFixed(0), color },
    HIT_PATHS[side]
  )
}

/** Shows a heal or a shield above the unit that receives it. */
export function displayHealNumber(
  scene: Phaser.Scene,
  { amount, type, ...config }: NumberConfig & { amount: number; type: HealType }
) {
  const label = amount.toFixed(0)
  return type === HealType.HEAL
    ? displayNumber(
        scene,
        { ...config, label: `+${label}`, color: HEAL_COLOR },
        HEAL_PATH
      )
    : displayNumber(
        scene,
        { ...config, label, color: SHIELD_COLOR },
        SHIELD_PATH
      )
}

/**
 * Shows a word such as "DODGE!" or a gold gain on a unit, with an icon if there is one. Its characters
 * must be in the pixel font: see `SMALL_CHARACTERS`.
 */
export function displayCombatWord(
  scene: Phaser.Scene,
  config: {
    x: number
    y: number
    label: string
    color: string
    icon?: PopupIcon
  }
) {
  return displayPopup(
    scene,
    { ...config, depth: DEPTH.TEXT },
    { ...TEXT_PATH, size: WORD_SIZE }
  )
}

/** Shows a text such as an ability name on a unit, for `duration` ms. */
export function displayCombatText(
  scene: Phaser.Scene,
  config: {
    x: number
    y: number
    label: string
    color: string
    duration?: number
  }
) {
  return displayPopup(scene, { ...config, depth: DEPTH.TEXT }, TEXT_PATH)
}

function displayNumber(
  scene: Phaser.Scene,
  { index, ...config }: NumberConfig & { label: string; color: string },
  path: NumberPath
) {
  return displayPopup(
    scene,
    {
      ...config,
      icon: { key: getEffectIconKey(index), scale: ART_SCALE, gap: 0 }
    },
    path
  )
}

function displayPopup(
  scene: Phaser.Scene,
  {
    x,
    y,
    label,
    color,
    icon,
    depth = DEPTH.DAMAGE_TEXT,
    duration = LIFETIME
  }: {
    x: number
    y: number
    label: string
    color: string
    /** Shown only if its texture exists. */
    icon?: PopupIcon
    depth?: number
    duration?: number
  },
  { size, ...path }: NumberPath
) {
  // A damage can arrive while the scene shuts down.
  if (!scene.sys.displayList) return undefined

  const text = size.pixelFont
    ? createPixelText(scene, label, color, size.pixelFont, size.rest)
    : createText(scene, label, color, size)
  const children: (
    | GameObjects.Image
    | GameObjects.Text
    | GameObjects.BitmapText
  )[] = [text]

  if (icon && scene.textures.exists(icon.key)) {
    const { key, scale, after, gap = -4 } = icon
    const image = new GameObjects.Image(scene, 0, 0, key).setScale(scale)
    // Side by side, centered together.
    const side = after ? 1 : -1
    image.x = (side * (text.displayWidth + gap)) / 2
    text.x = (-side * (image.displayWidth + gap)) / 2
    children.unshift(image)
  }
  if (size.pixelFont) {
    for (const child of children) {
      child.x = alignPixelCenter(child.x, child.displayWidth, 1)
      child.y = alignPixelCenter(child.y, child.displayHeight, 1)
    }
  }

  // At scale 1, the text has its size at rest.
  // A container ignores its children's depths and draws them in order: only its own depth counts.
  const container = scene.add
    .container(x + path.x, y + path.y, children)
    .setDepth(depth)
    .setScale(size.pop / size.rest)

  const top = container.y - path.rise
  const rise = {
    arc: {
      value: top,
      duration: duration / 2,
      ease: "Quad.easeOut",
      yoyo: true
    },
    rise: { value: top, duration },
    glide: { value: top, duration, ease: "Quad.easeOut" },
    hold: {
      value: top,
      delay: CRIT_HOLD,
      duration: duration - CRIT_HOLD,
      ease: "Quad.easeIn"
    }
  }[path.motion]
  scene.tweens.add({
    targets: container,
    ease: "Linear",
    duration,
    x: container.x + path.sideways,
    y: rise,
    scale: {
      value: 1,
      duration: SHRINK_DURATION,
      ease: size.pixelFont ? easeByWholeScales(size) : "Quad.easeOut"
    },
    alpha: {
      value: 0,
      delay: duration - FADE_DURATION,
      duration: FADE_DURATION
    },
    onComplete: () => container.destroy()
  })
  return container
}

/** "Quad.easeOut" that only stops at whole scales. */
function easeByWholeScales({ pop, rest }: PopupSize) {
  const steps = pop - rest
  return (progress: number) =>
    Math.round(Phaser.Math.Easing.Quadratic.Out(progress) * steps) / steps
}

function createPixelText(
  scene: Phaser.Scene,
  label: string,
  color: string,
  pixelFont: PixelFont,
  scale: number
) {
  const font = ensurePixelFont(scene, pixelFont, color, OUTLINE_COLOR)
  return new GameObjects.BitmapText(scene, 0, 0, font, label)
    .setOrigin(0.5)
    .setScale(scale)
}

function createText(
  scene: Phaser.Scene,
  label: string,
  color: string,
  { pop, rest }: PopupSize
) {
  // Drawn at its largest size, then reduced. The smoothing keeps its strokes: the game has none by default.
  const text = new GameObjects.Text(scene, 0, 0, label, {
    fontSize: `${pop}px`,
    fontFamily: `${COMBAT_FONT}, sans-serif`,
    fontStyle: "bold", // for the languages that the font does not cover
    color,
    strokeThickness: TEXT_OUTLINE,
    stroke: OUTLINE_COLOR
  })
  text.texture.setFilter(Phaser.Textures.FilterMode.LINEAR)
  return text.setOrigin(0.5).setScale(rest / pop)
}
