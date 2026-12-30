import type { MapSchema } from "@colyseus/schema"
import type Player from "../../models/colyseus-models/player"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import type GameRoom from "../../rooms/game-room"
import type GameState from "../../rooms/states/game-state"
import type { IPokemonEntity } from "../../types"
import type { Ability } from "../../types/enum/Ability"
import type { EffectEnum, EnvironmentalEffect } from "../../types/enum/Effect"
import type { AttackType } from "../../types/enum/Game"
import type { Item } from "../../types/enum/Item"
import type { Passive } from "../../types/enum/Passive"
import type { Board } from "../board"
import type { PokemonEntity } from "../pokemon-entity"
import type Simulation from "../simulation"

export type EffectOrigin = EffectEnum | Item | Passive | Ability

export abstract class Effect<EffectArgs, EffectReturnArgs = void> {
  priority: number = 0
  origin?: EffectOrigin
  apply: (args: EffectArgs) => EffectReturnArgs
  constructor(
    effect: (args: EffectArgs) => EffectReturnArgs,
    origin?: EffectOrigin
  ) {
    this.apply = effect
    this.origin = origin
  }
}

// applied for each active synergy effect on fight start, or when spawned, or when gaining synergy dynamically during fight
export class SynergyEffect extends Effect<{ pokemon: PokemonEntity }> {
  readonly doesNotRequireType: boolean // true when the effect is granted regardless of the Pokemon's type

  constructor(
    effect: (args: { pokemon: PokemonEntity }) => void,
    options?: { doesNotRequireType: boolean }
  ) {
    super(effect)
    this.doesNotRequireType = options?.doesNotRequireType ?? false
  }
}

// applied on fight start or when spawning
export class OnSpawnEffect extends Effect<{
  entity: PokemonEntity
  player?: Player
  isSpawn?: boolean
}> {}

// effect applied when consuming a dish, either at the start of the fight or when eating a dish on the bench
interface OnDishConsumedEffectArgs {
  pokemon: Pokemon
  dish: Item
  player?: Player
  entity?: PokemonEntity
}
export class OnDishConsumedEffect extends Effect<OnDishConsumedEffectArgs> {}

// item effect applied on fight start of after stealing/obtaining an item
export class OnItemGainedEffect extends Effect<{
  pokemon: PokemonEntity
  item: Item
}> {}

// item effect applied when item is removed during a fight (stolen, destroyed, consummed...)
export class OnItemLostInCombatEffect extends Effect<{
  pokemon: PokemonEntity
  item: Item
}> {}

interface OnStageStartEffectArgs {
  player: Player
  pokemon?: Pokemon
  room: GameRoom
}

// applied in between rounds at the start of the picking phase
export class OnStageStartEffect extends Effect<OnStageStartEffectArgs> {}

// applied when pokemon is moved to another position on the board during pick phases

interface OnChangePositionEffectArgs {
  pokemon: Pokemon
  player: Player
  state?: GameState // can be undefined for bots updatePlayerTeam method
  room?: GameRoom // can be undefined for bots updatePlayerTeam method
  oldX: number
  oldY: number
  newX: number
  newY: number
}

export class OnChangePositionEffect extends Effect<OnChangePositionEffectArgs> {}

// applied after evolution

export class OnEvolutionEffect extends Effect<{
  pokemonEvolved: Pokemon
  player: Player
}> {}

// applied when a pokemon enters or leaves the spotlight

export class OnSpotlightChangeEffect extends Effect<{
  pokemon: Pokemon
  player: Player
  inSpotlight: boolean
}> {}

// applied when a pokemon is benched during a fight
interface OnBenchedDuringFightEffectArgs {
  pokemon: Pokemon
  player: Player
  simulation: Simulation
}

export class OnBenchedDuringFightEffect extends Effect<OnBenchedDuringFightEffectArgs> {}

interface OnSimulationStartEffectArgs {
  simulation: Simulation
  player?: Player
  team: MapSchema<PokemonEntity>
  entity: PokemonEntity
}

// applied after simulation started, when the board is fully set up
export class OnSimulationStartEffect extends Effect<OnSimulationStartEffectArgs> {}

interface OnItemDroppedEffectArgs {
  pokemon: Pokemon
  player: Player
  item: Item
  room: GameRoom
}

// called when an item is dragged to a pokemon ; return false to prevent equipping the item
export class OnItemDroppedEffect extends Effect<
  OnItemDroppedEffectArgs,
  boolean
> {}

interface OnItemUnequippedEffectArgs {
  pokemon: Pokemon
  player: Player
  item: Item
}

export class OnItemUnequippedEffect extends Effect<OnItemUnequippedEffectArgs> {}

export interface OnKillEffectArgs {
  attacker: PokemonEntity
  target: PokemonEntity
  board: Board
  attackType: AttackType
}

// applied after knocking out an enemy
export class OnKillEffect extends Effect<OnKillEffectArgs> {}

// applied on KO (does not proc if resurrection)
export interface OnDeathEffectArgs {
  board: Board
  pokemon: PokemonEntity
  attacker: PokemonEntity | null
}

export class OnDeathEffect extends Effect<OnDeathEffectArgs> {}

// applied when a pokemon start the resurrecting animation

export class OnResurrectingEffect extends Effect<OnDeathEffectArgs> {}

export interface OnResurrectionEffectArgs {
  pokemon: PokemonEntity
  board: Board
}

// applied after a pokemon is resurrected
export class OnResurrectionEffect extends Effect<OnResurrectionEffectArgs> {}

export interface OnShieldGainedEffectArgs {
  pokemon: PokemonEntity
  shieldAmountGained: number
}

export class OnShieldGainedEffect extends Effect<OnShieldGainedEffectArgs> {}

export class PeriodicEffect extends Effect<{
  pokemon: PokemonEntity
  board: Board
}> {
  intervalMs: number
  timer: number
  count: number

  constructor(
    effect: (args: { pokemon: PokemonEntity; board: Board }) => void,
    origin: EffectOrigin,
    intervalMs: number,
    callImmediately: boolean = false
  ) {
    super(effect, origin)
    this.intervalMs = intervalMs
    this.timer = callImmediately ? 0 : intervalMs
    this.count = 0
  }

  update(dt: number, pokemon: PokemonEntity, board: Board) {
    this.timer -= dt
    if (this.timer <= 0) {
      this.count++
      this.apply({ pokemon, board })
      this.timer = this.intervalMs
    }
  }
}

interface OnHitEffectArgs {
  attacker: PokemonEntity
  target: PokemonEntity
  board: Board
  totalTakenDamage: number
  physicalDamage: number
  specialDamage: number
  trueDamage: number
}

// applied after every successful basic attack (not dodged or protected)
export class OnHitEffect extends Effect<OnHitEffectArgs> {}

interface OnAttackEffectArgs {
  pokemon: PokemonEntity
  target: PokemonEntity | null
  board: Board
  physicalDamage: number
  specialDamage: number
  trueDamage: number
  totalDamage: number
  totalTakenDamage: number
  crit: boolean
  isAttackSuccessful: boolean
  isTripleAttack?: boolean
  hasAttackKilled?: boolean
}

export class OnAttackEffect extends Effect<OnAttackEffectArgs> {}

// applied after casting an ability
export class OnAbilityCastEffect extends Effect<{
  pokemon: PokemonEntity
  board: Board
  target: PokemonEntity | null
  crit: boolean
}> {}

// applied when receiving the damage, just before applying the damage
export interface BeforeTakingDamageEffectArgs {
  pokemon: PokemonEntity
  attacker: PokemonEntity | null
  board: Board
  takenDamage: number // damage taken so far including shield damage and damage not applied yet
  residualDamage: number // damage not applied yet after damage reduction
  damageBeforeReduction: number // initial damage before any reduction
  attackType?: AttackType
  isRetaliation: boolean
}

export type BeforeTakingDamageEffectReturn = {
  newDeath?: boolean
  newResidualDamage?: number
  newTakenDamage?: number
} | void

export class BeforeTakingDamageEffect extends Effect<
  BeforeTakingDamageEffectArgs,
  BeforeTakingDamageEffectReturn
> {}

// applied after having received damage and not being KO

export interface OnDamageReceivedEffectArgs {
  pokemon: PokemonEntity
  attacker: PokemonEntity | null
  board: Board
  damage: number
  damageBeforeReduction: number
  attackType?: AttackType
  isRetaliation: boolean
}

export class OnDamageReceivedEffect extends Effect<OnDamageReceivedEffectArgs> {}

export interface OnHealReceivedEffectArgs {
  pokemon: PokemonEntity
  healReceived: number
  origin: IPokemonEntity | EnvironmentalEffect
}

export class OnHealReceivedEffect extends Effect<OnHealReceivedEffectArgs> {}

// applied after having received a basic attack
export interface OnAttackReceivedEffectArgs {
  pokemon: PokemonEntity
  attacker: PokemonEntity
  board: Board
  physicalDamage: number
  specialDamage: number
  trueDamage: number
  totalDamage: number
  isTripleAttack?: boolean
  attackType?: AttackType
  crit: boolean
}

export class OnAttackReceivedEffect extends Effect<OnAttackReceivedEffectArgs> {}

// applied after dealing damage
export interface OnDamageDealtEffectArgs {
  pokemon: PokemonEntity
  target: PokemonEntity
  damage: number
  attackType?: AttackType
  isRetaliation: boolean
}

export class OnDamageDealtEffect extends Effect<OnDamageDealtEffectArgs> {}

export interface OnMoveEffectArgs {
  pokemon: PokemonEntity
  board: Board
  oldX: number
  oldY: number
  newX: number
  newY: number
}

export class OnMoveEffect extends Effect<OnMoveEffectArgs> {}

// applied after taking a hit that removed all the remaining shield
interface OnShieldDepletedEffectArgs {
  pokemon: PokemonEntity
  attacker: PokemonEntity | null
  board: Board
  damage: number
}

export class OnShieldDepletedEffect extends Effect<OnShieldDepletedEffectArgs> {}

// applied after a Ground Pokémon digs the ground between rounds

export class OnGroundDiggingEffect extends Effect<{
  pokemon: Pokemon
  player: Player
}> {}

// applied when receiving burn status and not already burning

export class OnBurnEffect extends Effect<{
  pokemon: PokemonEntity
  player?: Player
}> {}

export class OnStopBurningEffect extends Effect<{
  pokemon: PokemonEntity
  player?: Player
}> {}
