import type { Orientation } from "../enum/Game"

/**
 * Transfer.POKEMON_DAMAGE: all the damage that an attacker, or an effect, dealt to a target in one
 * update of the simulation. An attack is one message, whatever its damage types and on-hit effects.
 */
export interface DamageMessage {
  /** Simulation id. */
  id: string
  /** Attacker species, or the effect that dealt the damage. */
  index: string
  targetId: string
  x: number
  y: number
  physicalDamage: number
  specialDamage: number
  trueDamage: number
  /** Part of the damage is a critical hit. */
  crit: boolean
  /** Part of the damage is an auto attack. */
  autoAttack: boolean
  /** Missing when an effect deals the damage. */
  attackerId?: string
  attackerOrientation?: Orientation
}
