import { Item } from "../types"
import { EffectEnum } from "../types/enum/Effect"
import type { PokemonEntity } from "./pokemon-entity"

export function canDodge(
  pokemon: PokemonEntity,
  attacker: PokemonEntity | null
): boolean {
  if (
    pokemon.status.paralysis ||
    pokemon.status.sleep ||
    pokemon.status.freeze ||
    pokemon.status.locked ||
    pokemon.effects.has(EffectEnum.VICTINI_PASSIVE)
  ) {
    return false
  }
  if (
    attacker?.items.has(Item.XRAY_VISION) ||
    attacker?.effects.has(EffectEnum.LOCK_ON)
  ) {
    return false
  }
  return true
}
