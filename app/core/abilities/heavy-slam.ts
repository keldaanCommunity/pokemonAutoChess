import { AbilityConfigs } from "../../config/game/abilities"
import {
  getAbilityAnimTimeScale,
  getAttackSpeed
} from "../../config/game/ability-animation-speed"
import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import { DelayedCommand } from "../simulation-command"
import { AbilityStrategy } from "./ability-strategy"

export class HeavySlamStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    // the slam lands with the caster's Hop, sped up to fit in one attack slot
    const { hopDuration, landingTime } = AbilityConfigs[Ability.HEAVY_SLAM]
    const attackSpeed = getAttackSpeed(pokemon.speed, pokemon.status.paralysis)
    const impactDelay = Math.round(
      landingTime /
        getAbilityAnimTimeScale(hopDuration, attackSpeed, Ability.HEAVY_SLAM)
    )
    super.process(pokemon, board, target, crit, true)
    pokemon.broadcastAbility({
      targetX: target.positionX,
      targetY: target.positionY,
      ap: Math.round(pokemon.ap * (crit ? pokemon.critPower : 1)),
      data: { impactDelay }
    })
    const shield = [10, 20, 40, 80][pokemon.stars - 1] ?? 80
    let damage = [15, 30, 60, 120][pokemon.stars - 1] ?? 120
    if (pokemon.maxHP > target.maxHP) {
      damage = Math.round(
        damage * (1 + (0.5 * (pokemon.maxHP - target.maxHP)) / target.maxHP)
      )
    }
    pokemon.addShield(shield, pokemon, 0, false)
    pokemon.commands.push(
      new DelayedCommand(() => {
        board
          .getAdjacentCells(pokemon.positionX, pokemon.positionY, false)
          .forEach((cell) => {
            if (cell.value && pokemon.team != cell.value.team) {
              cell.value.handleSpecialDamage(
                damage,
                board,
                AttackType.SPECIAL,
                pokemon,
                crit
              )
            }
          })
      }, impactDelay)
    )
  }
}
