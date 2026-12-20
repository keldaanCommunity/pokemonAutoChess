import { BASE_PROJECTILE_SPEED } from "../../../../../config"
import { StatusConfigs } from "../../../../../config/game/statuses"
import {
  getAttackAnimDuration,
  getAttackDuration,
  getAttackHitDelay
} from "../../../../../core/attack-timings"
import { distanceC } from "../../../../../utils/distance"

export type AttackTimingInput = {
  pokemonIndex: string
  speed: number
  paralyzed: boolean
  positionX: number
  positionY: number
  targetX: number
  targetY: number
}

// Preview of core/attack-timings.ts for the debug page, from plain inputs instead of an entity.
export function getAttackTimings(pokemon: AttackTimingInput): {
  delayBeforeShoot: number
  travelTime: number
  attackDuration: number
  animDuration: number
} {
  const speedFactor = 1 - StatusConfigs.PARALYSIS.speedReductionPercent / 100
  const speed = pokemon.paralyzed ? pokemon.speed * speedFactor : pokemon.speed
  const attackDuration = getAttackDuration(speed)
  const animDuration = getAttackAnimDuration(
    pokemon.pokemonIndex,
    attackDuration
  )
  const delayBeforeShoot = getAttackHitDelay(
    pokemon.pokemonIndex,
    attackDuration
  )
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
