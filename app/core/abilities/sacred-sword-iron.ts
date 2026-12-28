import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class SacredSwordIronStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit, true)
    // read before the damage: a KO can trigger effects that change them
    const { positionX: targetX, positionY: targetY } = target
    const { positionX, positionY, orientation } = pokemon
    const ap = Math.round(pokemon.ap * (crit ? pokemon.critPower : 1))
    const buffPerFallenAlly = [1, 1, 2, 4][pokemon.stars - 1] ?? 4
    const damageMultiplier = [1, 2, 3, 6][pokemon.stars - 1] ?? 6
    const ppPerFallenAlly = [1, 3, 5, 10][pokemon.stars - 1] ?? 10
    const nbFallenAllies = board.getFallenAlliesCount(pokemon)
    const buff = buffPerFallenAlly * nbFallenAllies

    // before the damage, which depends on the attack
    pokemon.addAttack(buff, pokemon, 0, false)
    pokemon.addDefense(buff, pokemon, 0, false)

    const { death } = target.handleSpecialDamage(
      damageMultiplier * pokemon.atk,
      board,
      AttackType.TRUE,
      pokemon,
      crit
    )
    const ppBeforeRegain = pokemon.pp
    if (death) {
      pokemon.addPP(ppPerFallenAlly * nbFallenAllies, pokemon, 0, false)
    }
    pokemon.broadcastAbility({
      skill: Ability.SACRED_SWORD_IRON,
      ap,
      positionX,
      positionY,
      orientation,
      targetX,
      targetY,
      data: {
        fallenAllies: nbFallenAllies,
        restoresPP: pokemon.pp > ppBeforeRegain
      }
    })
  }
}
