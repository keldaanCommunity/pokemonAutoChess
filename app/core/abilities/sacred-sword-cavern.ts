import { AbilityConfigs } from "../../config/game/abilities"
import { Ability } from "../../types/enum/Ability"
import { AttackType } from "../../types/enum/Game"
import { distanceC } from "../../utils/distance"
import { min } from "../../utils/number"
import type { Board } from "../board"
import { PeriodicEffect } from "../effects/effect"
import type { PokemonEntity } from "../pokemon-entity"
import { AbilityStrategy } from "./ability-strategy"

const SLASH_RANGE = 2

const getAnimationAp = (pokemon: PokemonEntity, crit: boolean) =>
  Math.round(pokemon.ap * (crit ? pokemon.critPower : 1))

/** The current target if the slash can reach it, or else the nearest enemy. */
function getSlashTarget(pokemon: PokemonEntity, board: Board) {
  const { positionX, positionY } = pokemon
  const distance = (enemy: PokemonEntity) =>
    distanceC(positionX, positionY, enemy.positionX, enemy.positionY)
  const enemies = board
    .getCellsInRange(positionX, positionY, SLASH_RANGE, false)
    .map((cell) => cell.value)
    .filter(
      (entity): entity is PokemonEntity =>
        entity !== undefined &&
        entity.team !== pokemon.team &&
        entity.isTargettableBy(pokemon)
    )
    .sort((a, b) => distance(a) - distance(b))
  return (
    enemies.find((enemy) => enemy.id === pokemon.targetEntityId) ?? enemies[0]
  )
}

/** Raises the defense, then ends with a slash. */
class SacredSwordCavernEffect extends PeriodicEffect {
  crit: boolean
  physicalDamageReducedAtCast: number
  defenseBuff: number

  constructor(pokemon: PokemonEntity, crit: boolean) {
    super(
      ({ pokemon, board }) => this.slash(pokemon, board),
      Ability.SACRED_SWORD_CAVERN,
      AbilityConfigs[Ability.SACRED_SWORD_CAVERN].effectDuration
    )
    this.crit = crit
    this.physicalDamageReducedAtCast = pokemon.physicalDamageReduced
    this.defenseBuff = [5, 10, 15, 30][pokemon.stars - 1] ?? 30
    pokemon.addDefense(this.defenseBuff, pokemon, 0, false)
  }

  update(dt: number, pokemon: PokemonEntity, board: Board) {
    // a resurrection resets the stats: remove the buff before, not after
    if (pokemon.status.resurrecting) this.removeDefenseBuff(pokemon)
    super.update(dt, pokemon, board)
  }

  removeDefenseBuff(pokemon: PokemonEntity) {
    pokemon.addDefense(-this.defenseBuff, pokemon, 0, false)
    this.defenseBuff = 0
  }

  slash(pokemon: PokemonEntity, board: Board) {
    pokemon.effectsSet.delete(this)
    this.removeDefenseBuff(pokemon)
    if (pokemon.status.resurrecting) return

    const target = getSlashTarget(pokemon, board)
    if (!target) return

    const blockedDamage =
      pokemon.physicalDamageReduced - this.physicalDamageReducedAtCast
    const slashFactor = [0.2, 0.35, 0.5, 1][pokemon.stars - 1] ?? 1
    const minDamage = [20, 35, 50, 100][pokemon.stars - 1] ?? 100
    // AP is applied here, so that it does not scale the minimum damage
    const damage = min(minDamage)(
      slashFactor * blockedDamage * (1 + pokemon.ap / 100)
    )
    const cells = board.getCellsInFront(pokemon, target, SLASH_RANGE)
    const animation = {
      skill: Ability.SACRED_SWORD_CAVERN,
      ap: getAnimationAp(pokemon, this.crit),
      positionX: pokemon.positionX,
      positionY: pokemon.positionY,
      orientation: pokemon.orientation,
      targetX: target.positionX,
      targetY: target.positionY
    }
    const targets: { x: number; y: number }[] = []
    cells.forEach((cell) => {
      if (cell.value && cell.value.team !== pokemon.team) {
        const { takenDamage } = cell.value.handleSpecialDamage(
          damage,
          board,
          AttackType.TRUE,
          pokemon,
          this.crit,
          false
        )
        if (takenDamage > 0) targets.push({ x: cell.x, y: cell.y })
      }
    })
    pokemon.broadcastAbility({ ...animation, data: { slash: true, targets } })
  }
}

export class SacredSwordCavernStrategy extends AbilityStrategy {
  process(
    pokemon: PokemonEntity,
    board: Board,
    target: PokemonEntity,
    crit: boolean
  ) {
    super.process(pokemon, board, target, crit, true)

    // casting again before the end of the effect: slash early
    pokemon.effectsSet.forEach((effect) => {
      if (effect instanceof SacredSwordCavernEffect) {
        effect.slash(pokemon, board)
      }
    })

    // broadcast after the early slash, whose animation ends the previous effect
    pokemon.broadcastAbility({
      ap: getAnimationAp(pokemon, crit),
      targetX: target.positionX,
      targetY: target.positionY
    })

    board
      .getAdjacentCells(pokemon.positionX, pokemon.positionY)
      .forEach((cell) => {
        if (cell.value && cell.value.team !== pokemon.team) {
          cell.value.setTarget(pokemon)
          pokemon.broadcastAbility({
            skill: "TAUNT_HIT",
            targetX: cell.x,
            targetY: cell.y
          })
        }
      })

    pokemon.effectsSet.add(new SacredSwordCavernEffect(pokemon, crit))
  }
}
