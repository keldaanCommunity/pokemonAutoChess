import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

export class ChargeBeamStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit, true)
    const chain = [target]
    const NB_MAX_TARGETS = 3
    for (
      let n = 1, x = target.positionX, y = target.positionY;
      n < NB_MAX_TARGETS;
      n++
    ) {
      const nextCell = board
        .getAdjacentCells(x, y)
        .find(
          (cell) =>
            cell.value &&
            cell.value.team === target.team &&
            !chain.includes(cell.value)
        )
      if (nextCell) {
        chain.push(nextCell.value!)
        x = nextCell.x
        y = nextCell.y
      }
    }

    // The beam jumps from one enemy to the next in this order.
    pokemon.broadcastAbility({
      skill: Ability.CHARGE_BEAM,
      targetX: target.positionX,
      targetY: target.positionY,
      ap: Math.round(pokemon.ap * (crit ? pokemon.critPower : 1)),
      data: {
        targets: chain.map(({ positionX, positionY }) => ({
          x: positionX,
          y: positionY
        }))
      }
    })

    const damage = [15, 30, 60, 120][pokemon.stars - 1] ?? 120
    for (const enemy of chain) {
      enemy.handleSpecialDamage(
        damage,
        board,
        AttackType.SPECIAL,
        pokemon,
        crit
      )
    }

    const apGain = [10, 20, 30, 40][pokemon.stars - 1] ?? 40
    pokemon.addAbilityPower(apGain, pokemon, 0, false)
  }
}
