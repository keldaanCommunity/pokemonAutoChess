import { BASE_PROJECTILE_SPEED } from "../config"
import { StatusConfigs } from "../config/game/statuses"
import delays from "../public/src/assets/pokemons/delays.json"
import type { IPokemonEntity } from "../types"
import { distanceC } from "../utils/distance"

/** Ticks per second of the SpriteCollab animation durations. */
export const POKEMON_ANIM_FPS = 36
/**
 * The attack animation never plays slower than its natural speed divided by this factor. When the
 * attack lasts longer, the Pokémon waits in its idle animation until the next attack.
 */
export const MAX_ATTACK_ANIM_SLOWDOWN = 1

/** Ticks before the hit (d) and total ticks (t) of a Pokémon's attack animation. */
export function getAttackAnimTicks(index: string): { d: number; t: number } {
  const delay = (delays as Record<string, { d: number; t: number }>)[index]
  const t = delay?.t > 0 ? delay.t : 36
  const d =
    typeof delay?.d === "number" && Number.isFinite(delay.d)
      ? Math.min(Math.max(delay.d, 0), t)
      : t / 2
  return { d, t }
}

/** Time between two basic attacks, in ms. */
export function getAttackDuration(speed: number): number {
  return 1000 / (0.4 + speed * 0.007)
}

/** How long the attack animation plays, in ms: the attack duration, capped by the animation's natural speed. */
export function getAttackAnimDuration(
  index: string,
  attackDuration: number
): number {
  const { t } = getAttackAnimTicks(index)
  const naturalDuration = (t * 1000) / POKEMON_ANIM_FPS
  return Math.min(attackDuration, naturalDuration * MAX_ATTACK_ANIM_SLOWDOWN)
}

/** Time from the start of the attack animation to the hit (or the projectile launch), in ms. */
export function getAttackHitDelay(
  index: string,
  attackDuration: number
): number {
  const { d, t } = getAttackAnimTicks(index)
  return (getAttackAnimDuration(index, attackDuration) * d) / t
}

export function getAttackTimings(pokemon: IPokemonEntity): {
  delayBeforeShoot: number
  travelTime: number
  attackDuration: number
  animDuration: number
} {
  const speedReductionParalysis =
    1 - StatusConfigs.PARALYSIS.speedReductionPercent / 100
  const speed = pokemon.status.paralysis
    ? pokemon.speed * speedReductionParalysis
    : pokemon.speed
  const attackDuration = getAttackDuration(speed)
  const animDuration = getAttackAnimDuration(pokemon.index, attackDuration)
  const delayBeforeShoot = getAttackHitDelay(pokemon.index, attackDuration)
  const distance = distanceC(
    pokemon.targetX,
    pokemon.targetY,
    pokemon.positionX,
    pokemon.positionY
  )
  const travelTime =
    (distance * 1000) / (BASE_PROJECTILE_SPEED * (1 + speed / 100))

  return { delayBeforeShoot, travelTime, attackDuration, animDuration }
}
