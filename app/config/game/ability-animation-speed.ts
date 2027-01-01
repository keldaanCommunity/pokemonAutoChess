import { Ability } from "../../types/enum/Ability"
import { StatusConfigs } from "./statuses"

/**
 * Base speed-up of the caster's ability sprite animation, before fitting it in
 * one attack slot. Abilities whose server timing follows a sprite frame read it
 * through `getAbilityAnimTimeScale` on both sides.
 */
export const AbilityAnimationBaseTimeScale: Partial<Record<Ability, number>> = {
  [Ability.HEAVY_SLAM]: 1.5,
  // The tail strike fires the stinger: bring it close to the cast.
  [Ability.FELL_STINGER]: 2.2,
  // Brings the arm extension (Shoot frame 3) and the beam to ~265 ms.
  [Ability.FLEUR_CANNON]: 1.25,
  // Brings the firing pose of the Sobble line to ~200 ms.
  [Ability.SNIPE_SHOT]: 1.5,
  // Brings the sprite's three strikes in step with the 0/200/400 ms hits.
  [Ability.SURGING_STRIKES]: 2.3,
  // Lands the sprite's punch (frame 4) on the 280 ms visual contact.
  [Ability.WICKED_BLOW]: 1.2,
  // Lowers Virizion's head (Shoot frame 3) as it dashes through the target.
  [Ability.SACRED_SWORD_GRASS]: 1.6,
  // Brings Moltres's wings snapping open (Pose frame 2) to ~190 ms.
  [Ability.OVERHEAT]: 1.6,
  // Opens Dialga's mouth (RearUp frame 3) at ~200 ms, when the orb leaves it.
  [Ability.ROAR_OF_TIME]: 1.4,
  // Dives Galarian Zapdos (Shoot frame 6) onto the 280 ms visual contact.
  [Ability.THUNDEROUS_KICK]: 1.4
}

/** Speed used for attack timings, paralysis included. */
export function getAttackSpeed(speed: number, paralysis: boolean) {
  return paralysis
    ? speed * (1 - StatusConfigs.PARALYSIS.speedReductionPercent / 100)
    : speed
}

/** Duration of one attack slot in ms; a cast takes the place of one attack. */
export function getAttackSlotDuration(attackSpeed: number) {
  return 1000 / (0.4 + attackSpeed * 0.007)
}

/**
 * Time scale of a caster's ability sprite animation lasting `naturalDuration`
 * ms: the ability's base speed-up, then compressed to fit in one attack slot.
 * Never slows an animation down.
 */
export function getAbilityAnimTimeScale(
  naturalDuration: number,
  attackSpeed: number,
  ability?: Ability | string
) {
  const base = AbilityAnimationBaseTimeScale[ability as Ability] ?? 1
  return (
    base *
    Math.max(1, naturalDuration / base / getAttackSlotDuration(attackSpeed))
  )
}
