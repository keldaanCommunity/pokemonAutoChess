import { MapSchema, Schema, type } from "@colyseus/schema"
import { BOARD_HEIGHT, BOARD_SIDE_HEIGHT, BOARD_WIDTH } from "../config"
import { AtlasTree } from "../config/game/atlas"
import { EffectConfigs } from "../config/game/effects"
import {
  AMORPHOUS_HP_BUFF_PER_SYNERGY_TIER,
  AMORPHOUS_SPEED_BUFF_PER_SYNERGY_TIER,
  SynergyConfigs,
  SynergyTiers
} from "../config/game/synergies"
import { WeatherConfigs } from "../config/game/weathers"
import type Player from "../models/colyseus-models/player"
import type { Pokemon } from "../models/colyseus-models/pokemon"
import PokemonFactory from "../models/pokemon-factory"
import { getPokemonData } from "../models/precomputed/precomputed-pokemon-data"
import { PRECOMPUTED_POKEMONS_PER_TYPE } from "../models/precomputed/precomputed-types"
import type GameRoom from "../rooms/game-room"
import {
  type IPokemon,
  type IPokemonEntity,
  type ISimulation,
  Title,
  Transfer
} from "../types"
import { Ability } from "../types/enum/Ability"
import { EffectEnum, type EnvironmentalEffect } from "../types/enum/Effect"
import {
  AttackType,
  BattleResult,
  GameMode,
  Orientation,
  PokemonActionState,
  Rarity,
  Team
} from "../types/enum/Game"
import {
  CraftableItemsNoScarves,
  Item,
  NonSpecialBerries,
  SynergyStones,
  WeatherRocksByWeather
} from "../types/enum/Item"
import { Passive } from "../types/enum/Passive"
import { Pkm } from "../types/enum/Pokemon"
import { Synergy } from "../types/enum/Synergy"
import { Weather, WeatherEffects } from "../types/enum/Weather"
import type { DamageMessage } from "../types/interfaces/DamageMessage"
import type { IPokemonData } from "../types/interfaces/PokemonData"
import { count, deduplicateArray, isIn, removeFromArray } from "../utils/array"
import { getAvatarString } from "../utils/avatar"
import { isOnBench } from "../utils/board"
import { logger } from "../utils/logger"
import { max } from "../utils/number"
import { pickRandomIn, randomBetween, shuffleArray } from "../utils/random"
import { schemaValues } from "../utils/schemas"
import { AbilityStrategies } from "./abilities/abilities"
import type { SurfStrategy } from "./abilities/surf"
import { Board } from "./board"
import Dps from "./dps"
import { DishEffects } from "./effects/dishes"
import {
  OnDishConsumedEffect,
  OnSimulationStartEffect,
  OnSpawnEffect
} from "./effects/effect"
import { WaterSpringEffect } from "./effects/passives"
import {
  cloneBugs,
  electricTripleAttackEffect,
  FightingKnockbackEffect,
  FireHitEffect,
  FlyingProtectionEffect,
  FossilPowerEffect,
  fightingTrainingEffect,
  GroundHoleEffect,
  humanHealEffect,
  normalShieldEffect,
  OnFieldDeathEffect,
  onFlowerMonDeath,
  pounceWandEffect,
  SoundCryEffect,
  SynergyEffects,
  wildBerserkEffect
} from "./effects/synergies"
import { PokemonEntity } from "./pokemon-entity"
import type { SimulationCommand } from "./simulation-command"
import { getStrongestUnit } from "./unit-score"

export default class Simulation extends Schema implements ISimulation {
  @type("string") id: string
  @type("string") bluePlayerId: string
  @type("string") redPlayerId: string
  @type("boolean") isGhostBattle: boolean
  @type({ map: PokemonEntity }) blueTeam = new MapSchema<PokemonEntity>()
  @type({ map: PokemonEntity }) redTeam = new MapSchema<PokemonEntity>()
  @type({ map: Dps }) blueDpsMeter = new MapSchema<Dps>()
  @type({ map: Dps }) redDpsMeter = new MapSchema<Dps>()
  @type("boolean") started: boolean
  @type("string") weather: Weather = Weather.NEUTRAL
  @type("string") winnerId = ""
  room: GameRoom
  blueEffects = new Set<EffectEnum>()
  redEffects = new Set<EffectEnum>()
  board: Board = new Board(BOARD_HEIGHT, BOARD_WIDTH)
  finished = false
  blueFlowerSpawn: number = 0
  redFlowerSpawn: number = 0
  stageLevel = 0
  bluePlayer: Player | undefined
  redPlayer: Player | undefined
  blueAbilitiesCast: Ability[] = []
  redAbilitiesCast: Ability[] = []
  stormLightningTimer = 0
  tidalWaveTimer = 0
  tidalWaveCounter = 0
  boardBurnTimer = 0
  entities: IPokemonEntity[] = []
  finishedAt: number = 0
  reinforcementsSent: boolean = false
  commands = [] as SimulationCommand[]
  /** Damage of the current update, one message per source and target. */
  damageMessages = new Map<string, DamageMessage>()

  constructor(
    id: string,
    room: GameRoom,
    bluePlayer: Player,
    redPlayer: Player | { id: "pve"; board: MapSchema<Pokemon> },
    stageLevel: number,
    weather: Weather,
    isGhostBattle = false
  ) {
    super()
    this.id = id
    this.room = room
    this.bluePlayer = bluePlayer
    this.redPlayer = redPlayer.id === "pve" ? undefined : (redPlayer as Player)
    this.bluePlayerId = bluePlayer.id
    this.redPlayerId = redPlayer.id
    this.stageLevel = stageLevel
    this.weather = weather
    this.isGhostBattle = isGhostBattle
    this.board = new Board(BOARD_HEIGHT, BOARD_WIDTH)
    this.started = false

    this.bluePlayer.effects.forEach((e) => this.blueEffects.add(e))
    this.redPlayer?.effects.forEach((e) => this.redEffects.add(e))

    // beforeSimulationStart hooks
    const playerEffects: [
      Player | undefined,
      Set<EffectEnum>,
      Set<EffectEnum>
    ][] = [
      [this.bluePlayer, this.blueEffects, this.redEffects],
      [this.redPlayer, this.redEffects, this.blueEffects]
    ]
    for (const [player, teamEffects, opponentEffects] of playerEffects) {
      if (player) {
        player.board.forEach((pokemon, id) => {
          pokemon.beforeSimulationStart({
            simulationId: this.id,
            isGhostBattle: this.isGhostBattle,
            weather: this.weather,
            player,
            teamEffects,
            opponentEffects
          })
          if (isOnBench(pokemon)) {
            // OnBenchedDuringFightEffect should be applied here
            if (
              teamEffects.has(EffectEnum.COACHING) &&
              pokemon.hasSynergy(Synergy.FIGHTING)
            ) {
              fightingTrainingEffect.apply({
                pokemon,
                player,
                simulation: this
              })
            }
          }
        })
      }
    }

    const weatherEffect = WeatherEffects.get(this.weather)
    if (weatherEffect) {
      this.blueEffects.add(weatherEffect)
      this.redEffects.add(weatherEffect)
    }

    this.finished = false
    this.winnerId = ""
    const { initialDelayMinMs, initialDelayMaxMs } = WeatherConfigs.STORM
    this.stormLightningTimer = randomBetween(
      initialDelayMinMs,
      initialDelayMaxMs
    )
    if (
      SynergyTiers[Synergy.AQUATIC].some(
        (e) => this.blueEffects.has(e) || this.redEffects.has(e)
      )
    ) {
      this.tidalWaveTimer = SynergyConfigs.AQUATIC.firstWaveDelaySeconds * 1000
    }
    if (
      this.blueEffects.has(EffectEnum.DESOLATE_LAND) ||
      this.redEffects.has(EffectEnum.DESOLATE_LAND)
    ) {
      this.boardBurnTimer = 10000
    }

    this.bluePlayer.board.forEach((pokemon) => {
      if (!isOnBench(pokemon)) {
        this.addPokemon(
          pokemon,
          pokemon.positionX,
          pokemon.positionY - 1,
          Team.BLUE_TEAM
        )
      }
    })

    const redBoard = this.redPlayer ? this.redPlayer.board : redPlayer.board
    redBoard.forEach((pokemon) => {
      if (!isOnBench(pokemon)) {
        this.addPokemon(
          pokemon,
          pokemon.positionX,
          5 - (pokemon.positionY - 1),
          Team.RED_TEAM
        )
      }
    })

    this.applyPostEffects(bluePlayer.board, redBoard)
  }

  broadcastToSpectators(transfer: Transfer, data: any) {
    if (!this.room) return
    const players = this.room.state.players
    for (const client of this.room.clients) {
      const spectatedPlayer = players.get(client.userData?.spectatedPlayerId)
      if (spectatedPlayer?.simulationId === this.id) {
        client.send(transfer, data)
      }
    }
  }

  /** Adds a damage to the message that its source sends about this target at the end of the update. */
  reportDamage({
    source,
    target,
    attackType,
    amount,
    isAutoAttack,
    isCrit
  }: {
    source: PokemonEntity | EffectEnum
    target: PokemonEntity
    attackType: AttackType
    amount: number
    isAutoAttack: boolean
    isCrit: boolean
  }) {
    const attacker = source instanceof PokemonEntity ? source : null
    const key = `${attacker?.id ?? source} ${target.id}`
    const message: DamageMessage = this.damageMessages.get(key) ?? {
      id: this.id,
      index: attacker?.index ?? (source as EffectEnum),
      targetId: target.id,
      x: target.positionX,
      y: target.positionY,
      physicalDamage: 0,
      specialDamage: 0,
      trueDamage: 0,
      crit: false,
      autoAttack: false,
      ...(attacker && {
        attackerId: attacker.id,
        attackerOrientation: attacker.orientation
      })
    }
    if (attackType === AttackType.PHYSICAL) message.physicalDamage += amount
    else if (attackType === AttackType.SPECIAL) message.specialDamage += amount
    else message.trueDamage += amount
    message.crit ||= isCrit
    message.autoAttack ||= isAutoAttack
    this.damageMessages.set(key, message)
  }

  broadcastDamage() {
    this.damageMessages.forEach((message) => {
      this.broadcastToSpectators(Transfer.POKEMON_DAMAGE, message)
    })
    this.damageMessages.clear()
  }

  start() {
    this.started = true
    // post simulation start hooks
    for (const [player, team] of [
      [this.bluePlayer, this.blueTeam] as const,
      [this.redPlayer, this.redTeam] as const
    ]) {
      team.forEach((entity: PokemonEntity) => {
        const boardPokemon = entity.refToBoardPokemon as Pokemon
        if (boardPokemon && boardPokemon.dishes.size > 0) {
          boardPokemon.dishes.forEach((dish) => {
            this.applyDishEffects(dish, boardPokemon, entity, player)
          })
          boardPokemon.action = PokemonActionState.IDLE
          boardPokemon.dishes.clear() // consume all dishes
        }

        entity.getEffects(OnSimulationStartEffect).forEach((effect) => {
          effect.apply({
            simulation: this,
            player: entity.player,
            team,
            entity
          })
        })
      })
    }
  }

  getEffects(playerId: string) {
    return playerId === this.bluePlayer?.id
      ? this.blueEffects
      : playerId === this.redPlayer?.id
        ? this.redEffects
        : undefined
  }

  getDpsMeter(playerId: string) {
    return playerId === this.bluePlayer?.id
      ? this.blueDpsMeter
      : playerId === this.redPlayer?.id
        ? this.redDpsMeter
        : undefined
  }

  getEffectDps(team: Team, effect: EnvironmentalEffect): Dps {
    const meter = team === Team.BLUE_TEAM ? this.blueDpsMeter : this.redDpsMeter
    let dps = meter.get(effect)
    if (!dps) {
      dps = new Dps(effect, effect)
      meter.set(effect, dps)
    }
    return dps
  }

  getTeam(playerId: string) {
    return playerId === this.bluePlayer?.id
      ? this.blueTeam
      : playerId === this.redPlayer?.id
        ? this.redTeam
        : undefined
  }

  getOpponentTeam(playerId: string) {
    return playerId === this.bluePlayer?.id
      ? this.redTeam
      : playerId === this.redPlayer?.id
        ? this.blueTeam
        : undefined
  }

  addPokemon(
    pokemon: Pokemon,
    x: number,
    y: number,
    team: Team,
    isSpawn = false,
    skipSynergyEffects = false
  ) {
    const player = team === Team.BLUE_TEAM ? this.bluePlayer : this.redPlayer
    const entity = new PokemonEntity(pokemon, x, y, team, this)
    entity.isSpawn = isSpawn
    entity.orientation =
      team === Team.BLUE_TEAM ? Orientation.UPRIGHT : Orientation.DOWNLEFT
    if (!skipSynergyEffects) this.applySynergyEffects(entity)
    this.applyItemsEffects(entity)

    this.board.setEntityOnCell(entity.positionX, entity.positionY, entity)

    const dps = new Dps(
      entity.id,
      getAvatarString(entity.index, entity.shiny, entity.emotion)
    )
    if (team == Team.BLUE_TEAM) {
      this.blueTeam.set(entity.id, entity)
      this.blueDpsMeter.set(entity.id, dps)
    }
    if (team == Team.RED_TEAM) {
      this.redTeam.set(entity.id, entity)
      this.redDpsMeter.set(entity.id, dps)
    }
    this.entities.push(entity)

    /*
    Effects appliance order:
    1) Synergy effects
    2) Item effects
    3) OnSpawn effects (can include effects coming from synergies/items)
    */

    pokemon.onSpawn({ entity, simulation: this, isSpawn })
    entity.getEffects(OnSpawnEffect).forEach((effect) => {
      effect.apply({ entity, player, isSpawn })
    })

    return entity
  }

  getFirstFreeCell(team: Team): { x: number; y: number } | null {
    if (team === Team.BLUE_TEAM) {
      for (let y = 0; y <= BOARD_SIDE_HEIGHT - 1; y++) {
        for (let x = 0; x < this.board.columns; x++) {
          if (
            this.board.isOnBoard(x, y) &&
            this.board.getEntityOnCell(x, y) === undefined
          ) {
            return { x, y }
          }
        }
      }
    } else {
      for (
        let y = this.board.rows - 1;
        y >= this.board.rows - BOARD_SIDE_HEIGHT;
        y--
      ) {
        for (let x = this.board.columns - 1; x >= 0; x--) {
          if (
            this.board.isOnBoard(x, y) &&
            this.board.getEntityOnCell(x, y) === undefined
          ) {
            return { x, y }
          }
        }
      }
    }
    return null
  }

  getClosestFreeCellTo(
    positionX: number,
    positionY: number,
    team: Team
  ): { x: number; y: number } | null {
    const placesToConsiderByOrderOfPriority = [
      [0, 0],
      [-1, 0],
      [+1, 0],
      [0, -1],
      [-1, -1],
      [+1, -1],
      [-1, +1],
      [+1, +1],
      [0, +1],
      [-2, 0],
      [+2, 0],
      [-2, -1],
      [+2, -1],
      [0, -2],
      [-1, -2],
      [+1, -2],
      [-2, -2],
      [+2, -2],
      [-2, +1],
      [+2, +1],
      [-3, 0],
      [+3, 0],
      [-3, -1],
      [+3, -1],
      [-3, -2],
      [+3, -2],
      [0, -3],
      [-1, -3],
      [+1, -3],
      [-2, -3],
      [+2, -3],
      [-3, -3],
      [+3, -3],
      [-3, +1],
      [+3, +1]
    ]
    for (const [dx, dy] of placesToConsiderByOrderOfPriority) {
      const x = positionX + dx
      const y = positionY + dy * (team === Team.BLUE_TEAM ? 1 : -1)

      if (
        this.board.isOnBoard(x, y) &&
        this.board.getEntityOnCell(x, y) === undefined
      ) {
        return { x, y }
      }
    }
    return this.getFirstFreeCell(team)
  }

  getClosestFreeCellToPokemon(
    pokemon: IPokemon,
    team: Team
  ): { x: number; y: number } | null {
    const positionX = pokemon.positionX
    const positionY =
      team === Team.BLUE_TEAM
        ? pokemon.positionY - 1
        : 5 - (pokemon.positionY - 1)
    return this.getClosestFreeCellTo(positionX, positionY, team)
  }

  getClosestFreeCellToPokemonEntity(
    pokemon: PokemonEntity,
    team: Team = pokemon.team
  ): { x: number; y: number } | null {
    return this.getClosestFreeCellTo(pokemon.positionX, pokemon.positionY, team)
  }

  applyItemsEffects(pokemon: PokemonEntity) {
    if (pokemon.passive === Passive.PICKUP && pokemon.items.size === 0) {
      pokemon.items.add(
        pickRandomIn(CraftableItemsNoScarves.concat(NonSpecialBerries))
      )
    }
    // wonderbox should be applied first so that wonderbox items effects can be applied after
    if (pokemon.items.has(Item.WONDER_BOX)) {
      pokemon.items.delete(Item.WONDER_BOX)

      const wonderboxItems: Item[] = []
      for (let n = 0; n < 2; n++) {
        const eligibleItems = CraftableItemsNoScarves.filter(
          (i) =>
            !isIn(SynergyStones, i) &&
            !wonderboxItems.includes(i) &&
            !pokemon.items.has(i) &&
            i !== Item.WONDER_BOX
        )
        wonderboxItems.push(pickRandomIn(eligibleItems))
      }

      wonderboxItems.forEach((item) => {
        if (pokemon.items.size < 3) {
          pokemon.items.add(item)
        }
      })
    }

    pokemon.items.forEach((item) => {
      pokemon.applyItemEffect(item)
    })
  }

  applySynergyEffects(pokemon: PokemonEntity, singleType?: Synergy) {
    const allyEffects =
      pokemon.team === Team.BLUE_TEAM ? this.blueEffects : this.redEffects
    const apply = (effect) => {
      this.applyEffect(pokemon, effect)
    }

    if (singleType) {
      const effect = SynergyTiers[singleType].find((e) => allyEffects.has(e))
      if (effect && !pokemon.effects.has(effect)) {
        apply(effect)
      }
    } else {
      allyEffects.forEach((effect) => {
        apply(effect)
      })
    }

    if (
      (singleType === Synergy.SOUND ||
        (!singleType && pokemon.hasSynergy(Synergy.SOUND))) &&
      !SynergyTiers[Synergy.SOUND].some((e) => allyEffects.has(e))
    ) {
      // allow sound pokemon to always wake up allies without searching through the board twice
      pokemon.effectsSet.add(new SoundCryEffect())
    }

    if (pokemon.hasSynergy(Synergy.ELECTRIC) && pokemon.player) {
      const nbCellBatteries = schemaValues(pokemon.player.items).filter(
        (item) => item === Item.CELL_BATTERY
      ).length
      if (nbCellBatteries > 0) {
        pokemon.addSpeed(2 * nbCellBatteries, pokemon, 0, false)
      }
    }
    if (pokemon.refToBoardPokemon.supercharged) {
      const { speedBonus, shield } = EffectConfigs[EffectEnum.SUPERCHARGE]
      pokemon.refToBoardPokemon.supercharged = false
      pokemon.status.addElectricField(pokemon)
      pokemon.addSpeed(speedBonus, pokemon, 0, false)
      pokemon.addShield(shield, pokemon, 0, false)
    }
  }

  applyDishEffects(
    dish: Item,
    pokemon: Pokemon,
    entity: PokemonEntity | undefined,
    player: Player | undefined
  ) {
    const dishEffects = DishEffects[dish]
    if (!dishEffects) return
    dishEffects.forEach((effect) => {
      entity?.effectsSet.add(effect)
      if (effect instanceof OnDishConsumedEffect)
        effect.apply({ pokemon, dish, entity, player })
      if (effect instanceof OnSpawnEffect && entity)
        effect.apply({ entity, player, isSpawn: true })
    })

    if (pokemon.passive === Passive.GLUTTON && !entity?.isGhostOpponent) {
      pokemon.addMaxHP(20)
      entity?.addMaxHP(20, entity, 0, false)
      if (player && pokemon.maxHP > 750) {
        player.titles.add(Title.GLUTTON)
      }
    }
  }

  applyPostEffects(
    blueBoard: MapSchema<Pokemon>,
    redBoard: MapSchema<Pokemon>
  ) {
    /*
    in order:
    - spawns (bug, rotom, white flute, etc)
    - atlas effects
    - support items effects (exp share, gracidea etc)
    - target selection effects (ghost curse, comet shard etc)
    */

    // SPAWNS (bug, rotom, white flute, etc)
    for (const board of [blueBoard, redBoard]) {
      const teamIndex = board === blueBoard ? Team.BLUE_TEAM : Team.RED_TEAM
      const player = board === blueBoard ? this.bluePlayer : this.redPlayer
      const effects = board === blueBoard ? this.blueEffects : this.redEffects

      if (
        [
          EffectEnum.COCOON,
          EffectEnum.INFESTATION,
          EffectEnum.HORDE,
          EffectEnum.HEART_OF_THE_SWARM
        ].some((e) => effects.has(e))
      ) {
        cloneBugs({ board, effects, teamIndex, player, simulation: this })
      }

      board.forEach((pokemon) => {
        if (pokemon.items.has(Item.GOLD_MASK) && !isOnBench(pokemon)) {
          const candidates = deduplicateArray(
            schemaValues(pokemon.types).flatMap(
              (type) => PRECOMPUTED_POKEMONS_PER_TYPE[type] ?? []
            )
          ).map((p) => getPokemonData(p))
          const spawns: IPokemonData[] = []
          const pickSpawn = (rarity: Rarity, tier: number) => {
            const randomSpawn = pickRandomIn(
              candidates.filter((p) => p.rarity === rarity && p.stars === tier)
            )
            if (randomSpawn) {
              spawns.push(randomSpawn)
            } else {
              logger.info("no pokemon found for gold mask", rarity, tier)
            }
          }

          if (this.stageLevel <= 5) {
            pickSpawn(Rarity.COMMON, 1)
            pickSpawn(Rarity.COMMON, 1)
            pickSpawn(Rarity.COMMON, 1)
          } else if (this.stageLevel <= 10) {
            pickSpawn(Rarity.COMMON, 1)
            pickSpawn(Rarity.COMMON, 1)
            pickSpawn(Rarity.UNCOMMON, 1)
          } else if (this.stageLevel <= 15) {
            pickSpawn(Rarity.UNCOMMON, 1)
            pickSpawn(Rarity.UNCOMMON, 1)
            pickSpawn(Rarity.RARE, 1)
          } else if (this.stageLevel <= 20) {
            pickSpawn(Rarity.UNCOMMON, 1)
            pickSpawn(Rarity.RARE, 1)
            pickSpawn(Rarity.EPIC, 1)
          } else if (this.stageLevel <= 25) {
            pickSpawn(Rarity.UNCOMMON, 2)
            pickSpawn(Rarity.RARE, 1)
            pickSpawn(Rarity.EPIC, 1)
          } else if (this.stageLevel <= 30) {
            pickSpawn(Rarity.RARE, 2)
            pickSpawn(Rarity.EPIC, 1)
            pickSpawn(Rarity.EPIC, 1)
          } else if (this.stageLevel <= 35) {
            pickSpawn(Rarity.RARE, 2)
            pickSpawn(Rarity.EPIC, 2)
            pickSpawn(Rarity.UNIQUE, 3)
          } else {
            pickSpawn(Rarity.EPIC, 2)
            pickSpawn(Rarity.UNIQUE, 3)
            pickSpawn(Rarity.ULTRA, 2)
          }

          spawns.forEach((spawn) => {
            const coord = this.getClosestFreeCellToPokemon(pokemon, teamIndex)
            if (!coord) return
            const mon = PokemonFactory.createPokemonFromName(spawn.name)
            this.addPokemon(mon, coord.x, coord.y, teamIndex, true)
          })
        }
      })
    }

    // ATLAS EFFECTS
    for (const team of [this.blueTeam, this.redTeam]) {
      team.forEach((pokemon) => {
        const player = team === this.blueTeam ? this.bluePlayer : this.redPlayer
        if (player?.atlasManager.unlockedNodes.has("ampharos")) {
          const encountersUnlocked = schemaValues(
            player.atlasManager.unlockedNodes
          ).filter((nodeId) => AtlasTree.nodes[nodeId].type === "encounter")
          pokemon.addShield(10 * encountersUnlocked.length, pokemon, 0, false)
        }
        
        if (
          player?.atlasManager.unlockedNodes.has("azurill") &&
          pokemon.rarity === Rarity.COMMON
        ) {
          pokemon.addMaxHP(10 * pokemon.stars, pokemon, 0, false)
          pokemon.addAttack(1 * pokemon.stars, pokemon, 0, false)
          pokemon.addAbilityPower(10 * pokemon.stars, pokemon, 0, false)
        }

        if (
          player?.atlasManager.unlockedNodes.has("bidoof") &&
          pokemon.rarity === Rarity.UNCOMMON
        ) {
          pokemon.addMaxHP(20 * pokemon.stars, pokemon, 0, false)
          pokemon.addAttack(2 * pokemon.stars, pokemon, 0, false)
          pokemon.addAbilityPower(10 * pokemon.stars, pokemon, 0, false)
        }

        if (
          player?.atlasManager.unlockedNodes.has("loudred") &&
          pokemon.rarity === Rarity.RARE
        ) {
          pokemon.addMaxHP(30 * pokemon.stars, pokemon, 0, false)
          pokemon.addAttack(3 * pokemon.stars, pokemon, 0, false)
          pokemon.addAbilityPower(10 * pokemon.stars, pokemon, 0, false)
        }
      })
    }

    // SUPPORT ITEMS EFFECTS (exp share, gracidea etc)
    for (const team of [this.blueTeam, this.redTeam]) {
      team.forEach((pokemon) => {
        if (pokemon.items.has(Item.ABILITY_SHIELD)) {
          ;[-1, 0, 1].forEach((offset) => {
            const ally = this.board.getEntityOnCell(
              pokemon.positionX + offset,
              pokemon.positionY
            )
            if (ally && ally.team === pokemon.team) {
              ally.addShield(Math.ceil(0.2 * ally.maxHP), ally, 0, false)
              ally.status.triggerSafeguard(5000, ally, pokemon as PokemonEntity)
            }
          })
        }

        if (pokemon.items.has(Item.GRACIDEA_FLOWER)) {
          ;[-1, 0, 1].forEach((offset) => {
            const value = this.board.getEntityOnCell(
              pokemon.positionX + offset,
              pokemon.positionY
            )
            if (value) {
              value.addSpeed(20, pokemon, 0, false)
            }
          })
        }

        if (pokemon.items.has(Item.EXP_SHARE)) {
          ;[-1, 1].forEach((offset) => {
            const value = this.board.getEntityOnCell(
              pokemon.positionX + offset,
              pokemon.positionY
            )
            if (value) {
              if (value.atk > pokemon.atk) pokemon.atk = value.atk
              if (value.def > pokemon.def) pokemon.def = value.def
              if (value.speDef > pokemon.speDef) pokemon.speDef = value.speDef
              if (value.ap > pokemon.ap) pokemon.ap = value.ap
            }
          })
        }

        if (pokemon.passive === Passive.LUVDISC) {
          const lovers = [-1, 1].map((offset) =>
            this.board.getEntityOnCell(
              pokemon.positionX + offset,
              pokemon.positionY
            )
          )
          if (lovers[0] && lovers[1]) {
            const bestAtk = Math.max(lovers[0].atk, lovers[1].atk)
            const bestDef = Math.max(lovers[0].def, lovers[1].def)
            const bestSpeDef = Math.max(lovers[0].speDef, lovers[1].speDef)
            const bestAP = Math.max(lovers[0].ap, lovers[1].ap)
            lovers[0].atk = bestAtk
            lovers[1].atk = bestAtk
            lovers[0].def = bestDef
            lovers[1].def = bestDef
            lovers[0].speDef = bestSpeDef
            lovers[1].speDef = bestSpeDef
            lovers[0].ap = bestAP
            lovers[1].ap = bestAP
          }
        }
      })
    }

    // TARGET SELECTION EFFECTS (ghost curse)
    for (const team of [this.blueTeam, this.redTeam]) {
      const teamEffects =
        team === this.blueTeam ? this.blueEffects : this.redEffects
      const opponentTeam =
        team === this.blueTeam ? Team.RED_TEAM : Team.BLUE_TEAM

      if (
        teamEffects.has(EffectEnum.CURSE_OF_VULNERABILITY) ||
        teamEffects.has(EffectEnum.CURSE_OF_WEAKNESS) ||
        teamEffects.has(EffectEnum.CURSE_OF_TORMENT) ||
        teamEffects.has(EffectEnum.CURSE_OF_FATE)
      ) {
        this.applyCurse(EffectEnum.CURSE_OF_VULNERABILITY, opponentTeam)
      }

      if (
        teamEffects.has(EffectEnum.CURSE_OF_WEAKNESS) ||
        teamEffects.has(EffectEnum.CURSE_OF_TORMENT) ||
        teamEffects.has(EffectEnum.CURSE_OF_FATE)
      ) {
        this.applyCurse(EffectEnum.CURSE_OF_WEAKNESS, opponentTeam)
      }

      if (
        teamEffects.has(EffectEnum.CURSE_OF_TORMENT) ||
        teamEffects.has(EffectEnum.CURSE_OF_FATE)
      ) {
        this.applyCurse(EffectEnum.CURSE_OF_TORMENT, opponentTeam)
      }

      if (teamEffects.has(EffectEnum.CURSE_OF_FATE)) {
        this.applyCurse(EffectEnum.CURSE_OF_FATE, opponentTeam)
      }
    }
  }

  applyEffect(pokemon: PokemonEntity, effect: EffectEnum) {
    const player = pokemon.player
    switch (effect) {
      case EffectEnum.HONE_CLAWS:
        if (pokemon.hasSynergy(Synergy.DARK)) {
          const { critChancePercent, critPowerPercent } =
            EffectConfigs.HONE_CLAWS
          pokemon.addCritChance(critChancePercent, pokemon, 0, false)
          pokemon.addCritPower(critPowerPercent, pokemon, 0, false)
          pokemon.effects.add(EffectEnum.HONE_CLAWS)
        }
        break

      case EffectEnum.ASSURANCE:
        if (pokemon.hasSynergy(Synergy.DARK)) {
          const { critChancePercent, critPowerPercent } =
            EffectConfigs.ASSURANCE
          pokemon.addCritChance(critChancePercent, pokemon, 0, false)
          pokemon.addCritPower(critPowerPercent, pokemon, 0, false)
          pokemon.effects.add(EffectEnum.ASSURANCE)
        }
        break

      case EffectEnum.BEAT_UP:
        if (pokemon.hasSynergy(Synergy.DARK)) {
          const { critChancePercent, critPowerPercent } = EffectConfigs.BEAT_UP
          pokemon.addCritChance(critChancePercent, pokemon, 0, false)
          pokemon.addCritPower(critPowerPercent, pokemon, 0, false)
          pokemon.effects.add(EffectEnum.BEAT_UP)
        }
        break

      case EffectEnum.ANCIENT_POWER:
      case EffectEnum.ELDER_POWER:
      case EffectEnum.FORGOTTEN_POWER:
        if (pokemon.hasSynergy(Synergy.FOSSIL)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(new FossilPowerEffect(effect))
        }
        break

      case EffectEnum.FLAME_BODY:
      case EffectEnum.WILDFIRE:
      case EffectEnum.BLAZE:
      case EffectEnum.DESOLATE_LAND:
        if (pokemon.hasSynergy(Synergy.FIRE)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(new FireHitEffect(effect))
        }
        break

      case EffectEnum.INGRAIN:
      case EffectEnum.GROWTH:
      case EffectEnum.SPORE:
      case EffectEnum.OVERGROW:
        if (pokemon.hasSynergy(Synergy.GRASS)) {
          pokemon.effects.add(effect)
        }
        break

      case EffectEnum.RAIN_DANCE:
      case EffectEnum.DRIZZLE:
      case EffectEnum.PRIMORDIAL_SEA:
        if (pokemon.hasSynergy(Synergy.WATER)) {
          pokemon.effects.add(effect)
        }
        break

      case EffectEnum.STAMINA:
      case EffectEnum.STRENGTH:
      case EffectEnum.ENDURE:
      case EffectEnum.PURE_POWER:
        if (pokemon.hasSynergy(Synergy.NORMAL)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(normalShieldEffect)
        }
        break

      case EffectEnum.RISING_VOLTAGE:
      case EffectEnum.POWER_SURGE:
      case EffectEnum.SUPERCHARGED:
        if (pokemon.hasSynergy(Synergy.ELECTRIC)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(electricTripleAttackEffect)
        }
        break

      case EffectEnum.GUTS:
      case EffectEnum.STURDY:
      case EffectEnum.DEFIANT:
      case EffectEnum.COACHING:
        if (pokemon.hasSynergy(Synergy.FIGHTING)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(new FightingKnockbackEffect(effect))
        }
        break

      case EffectEnum.STEEL_SURGE:
      case EffectEnum.STEEL_SPIKE:
      case EffectEnum.CORKSCREW_CRASH:
      case EffectEnum.MAX_MELTDOWN:
        pokemon.addDefense(SynergyConfigs.STEEL.teamDefense, pokemon, 0, false)
        if (pokemon.hasSynergy(Synergy.STEEL)) {
          pokemon.effects.add(effect)
        }
        break

      case EffectEnum.BULK_UP:
      case EffectEnum.RAGE:
      case EffectEnum.ANGER_POINT:
        if (pokemon.hasSynergy(Synergy.FIELD)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(new OnFieldDeathEffect(effect))
        }
        break

      case EffectEnum.PURSUIT:
      case EffectEnum.BRUTAL_SWING:
      case EffectEnum.POWER_TRIP:
      case EffectEnum.MERCILESS:
        if (pokemon.hasSynergy(Synergy.MONSTER)) {
          pokemon.effects.add(effect)
        }
        break

      case EffectEnum.PRECOGNITION:
        if (pokemon.hasSynergy(Synergy.PSYCHIC)) {
          pokemon.effects.add(EffectEnum.PRECOGNITION)
          pokemon.addAbilityPower(
            EffectConfigs.PRECOGNITION.abilityPower,
            pokemon,
            0,
            false
          )
        }
        break

      case EffectEnum.AURA:
        if (pokemon.hasSynergy(Synergy.PSYCHIC)) {
          pokemon.effects.add(EffectEnum.AURA)
          pokemon.addAbilityPower(
            EffectConfigs.AURA.abilityPower,
            pokemon,
            0,
            false
          )
        }
        break

      case EffectEnum.TRANSCENDENCE:
        if (pokemon.hasSynergy(Synergy.PSYCHIC)) {
          pokemon.effects.add(EffectEnum.TRANSCENDENCE)
          pokemon.addAbilityPower(
            EffectConfigs.TRANSCENDENCE.abilityPower,
            pokemon,
            0,
            false
          )
        }
        break

      case EffectEnum.MEDITATE:
      case EffectEnum.FOCUS_ENERGY:
      case EffectEnum.CALM_MIND:
        if (pokemon.hasSynergy(Synergy.HUMAN)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(humanHealEffect)
        }
        break

      case EffectEnum.TAILWIND:
      case EffectEnum.FEATHER_DANCE:
      case EffectEnum.MAX_AIRSTREAM:
      case EffectEnum.SKYDIVE:
        if (pokemon.hasSynergy(Synergy.FLYING)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(new FlyingProtectionEffect(effect))
        }
        break

      case EffectEnum.SWIFT_SWIM:
      case EffectEnum.HYDRATION:
      case EffectEnum.WATER_VEIL:
      case EffectEnum.SURGE_SURFER:
        pokemon.effects.add(effect)
        break

      case EffectEnum.COTTONWEED:
      case EffectEnum.FLYCATCHER:
      case EffectEnum.FRAGRANT:
      case EffectEnum.FLOWER_POWER:
        if (pokemon.hasSynergy(Synergy.FLORA)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(onFlowerMonDeath)
        }
        break

      case EffectEnum.BATTLE_ARMOR:
        if (pokemon.hasSynergy(Synergy.ROCK)) {
          pokemon.addDefense(
            EffectConfigs.BATTLE_ARMOR.defense,
            pokemon,
            0,
            false
          )
          pokemon.effects.add(EffectEnum.BATTLE_ARMOR)
        }
        break

      case EffectEnum.MOUTAIN_RESISTANCE:
        if (pokemon.hasSynergy(Synergy.ROCK)) {
          pokemon.addDefense(
            EffectConfigs.MOUTAIN_RESISTANCE.defense,
            pokemon,
            0,
            false
          )
          pokemon.effects.add(EffectEnum.MOUTAIN_RESISTANCE)
        }
        break

      case EffectEnum.DIAMOND_STORM:
        if (pokemon.hasSynergy(Synergy.ROCK)) {
          pokemon.addDefense(
            EffectConfigs.DIAMOND_STORM.defense,
            pokemon,
            0,
            false
          )
          pokemon.effects.add(EffectEnum.DIAMOND_STORM)
        }
        break

      case EffectEnum.AROMATIC_MIST:
      case EffectEnum.FAIRY_AURA:
      case EffectEnum.PIXILATE:
      case EffectEnum.MOON_FORCE:
        if (pokemon.hasSynergy(Synergy.FAIRY)) {
          pokemon.effects.add(effect)
          if (
            pokemon.player?.items.includes(Item.LONG_WAND) &&
            pokemon.range > 1
          ) {
            pokemon.range += 1
          }
          if (pokemon.player?.items.includes(Item.POUNCE_WAND)) {
            pokemon.effectsSet.add(pounceWandEffect)
          }
          if (effect === EffectEnum.MOON_FORCE) {
            pokemon.addLuck(EffectConfigs.MOON_FORCE.luck, pokemon, 0, false)
          }
        }
        break

      case EffectEnum.DRAGON_ENERGY:
      case EffectEnum.DRAGON_SCALES:
      case EffectEnum.DRAGON_DANCE:
        if (pokemon.hasSynergy(Synergy.DRAGON)) {
          pokemon.effects.add(effect)
          if (player) {
            const dragonLevel = schemaValues(player.board).reduce(
              (acc, p) =>
                acc +
                (p.hasSynergy(Synergy.DRAGON) && !isOnBench(p) ? p.stars : 0),
              0
            )
            if (
              effect === EffectEnum.DRAGON_SCALES ||
              effect === EffectEnum.DRAGON_DANCE
            ) {
              const shield =
                dragonLevel * EffectConfigs.DRAGON_SCALES.shieldPerStar
              pokemon.addShield(shield, pokemon, 0, false)
            }
            if (effect === EffectEnum.DRAGON_DANCE) {
              const { abilityPowerPerStar, speedPerStar } =
                EffectConfigs.DRAGON_DANCE
              pokemon.addAbilityPower(
                dragonLevel * abilityPowerPerStar,
                pokemon,
                0,
                false
              )
              pokemon.addSpeed(dragonLevel * speedPerStar, pokemon, 0, false)
            }
          }
        }
        break

      case EffectEnum.CHILLY:
        pokemon.effects.add(EffectEnum.CHILLY)
        pokemon.addSpecialDefense(
          EffectConfigs.CHILLY.specialDefense,
          pokemon,
          0,
          false
        )
        break

      case EffectEnum.FROSTY:
        pokemon.effects.add(EffectEnum.FROSTY)
        pokemon.addSpecialDefense(
          EffectConfigs.FROSTY.specialDefense,
          pokemon,
          0,
          false
        )
        break

      case EffectEnum.FREEZING:
        pokemon.effects.add(EffectEnum.FREEZING)
        pokemon.addSpecialDefense(
          EffectConfigs.FREEZING.specialDefense,
          pokemon,
          0,
          false
        )
        break

      case EffectEnum.SHEER_COLD:
        pokemon.effects.add(EffectEnum.SHEER_COLD)
        pokemon.addSpecialDefense(
          EffectConfigs.SHEER_COLD.specialDefense,
          pokemon,
          0,
          false
        )
        break

      case EffectEnum.POISONOUS:
      case EffectEnum.VENOMOUS:
      case EffectEnum.TOXIC:
        if (pokemon.hasSynergy(Synergy.POISON)) {
          pokemon.effects.add(effect)
        }
        break

      case EffectEnum.LARGO:
      case EffectEnum.ALLEGRO:
      case EffectEnum.PRESTO:
        if (pokemon.hasSynergy(Synergy.SOUND)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(new SoundCryEffect(effect))
        }
        break

      case EffectEnum.COCOON:
      case EffectEnum.INFESTATION:
      case EffectEnum.HORDE:
      case EffectEnum.HEART_OF_THE_SWARM:
        if (pokemon.hasSynergy(Synergy.BUG)) {
          pokemon.effects.add(effect)
        }
        break

      case EffectEnum.TILLER:
      case EffectEnum.DIGGER:
      case EffectEnum.DRILLER:
      case EffectEnum.DEEP_MINER:
        if (pokemon.hasSynergy(Synergy.GROUND)) {
          pokemon.effects.add(effect)
          pokemon.effectsSet.add(new GroundHoleEffect(effect))
        }
        break

      case EffectEnum.DUBIOUS_DISC:
      case EffectEnum.LINK_CABLE:
      case EffectEnum.GOOGLE_SPECS:
        if (pokemon.hasSynergy(Synergy.ARTIFICIAL) && pokemon.items.size > 0) {
          const nbItems = max(3)(
            pokemon.items.size + (pokemon.items.has(Item.WONDER_BOX) ? 1 : 0)
          )
          const linkCableBonus = EffectConfigs.LINK_CABLE.itemBonusPercent
          const googleSpecsBonus = EffectConfigs.GOOGLE_SPECS.itemBonusPercent
          const attackBoost = {
            [EffectEnum.DUBIOUS_DISC]: 0,
            [EffectEnum.LINK_CABLE]: (linkCableBonus / 100) * pokemon.baseAtk,
            [EffectEnum.GOOGLE_SPECS]:
              (googleSpecsBonus / 100) * pokemon.baseAtk
          }[effect]
          const apBoost = {
            [EffectEnum.DUBIOUS_DISC]: 0,
            [EffectEnum.LINK_CABLE]: linkCableBonus,
            [EffectEnum.GOOGLE_SPECS]: googleSpecsBonus
          }[effect]
          const shieldBoost = {
            [EffectEnum.DUBIOUS_DISC]: 0,
            [EffectEnum.LINK_CABLE]: (linkCableBonus / 100) * pokemon.maxHP,
            [EffectEnum.GOOGLE_SPECS]: (googleSpecsBonus / 100) * pokemon.maxHP
          }[effect]
          pokemon.addAttack(attackBoost * nbItems, pokemon, 0, false)
          pokemon.addAbilityPower(apBoost * nbItems, pokemon, 0, false)
          pokemon.addShield(shieldBoost * nbItems, pokemon, 0, false)
          pokemon.effects.add(effect)
        }
        break

      case EffectEnum.GRASSY_TERRAIN:
        if (pokemon.hasSynergy(Synergy.GRASS)) {
          pokemon.status.grassField = true
          pokemon.effects.add(EffectEnum.GRASSY_TERRAIN)
        }
        break

      case EffectEnum.PSYCHIC_TERRAIN:
        if (pokemon.hasSynergy(Synergy.PSYCHIC)) {
          pokemon.status.addPsychicField(pokemon)
          pokemon.effects.add(EffectEnum.PSYCHIC_TERRAIN)
        }
        break

      case EffectEnum.ELECTRIC_TERRAIN:
        if (pokemon.hasSynergy(Synergy.ELECTRIC)) {
          pokemon.status.addElectricField(pokemon)
          pokemon.effects.add(EffectEnum.ELECTRIC_TERRAIN)
        }
        break

      case EffectEnum.MISTY_TERRAIN:
        if (pokemon.hasSynergy(Synergy.FAIRY)) {
          pokemon.status.fairyField = true
          pokemon.effects.add(EffectEnum.MISTY_TERRAIN)
        }
        break

      case EffectEnum.SHINING_RAY:
        if (pokemon.inSpotlight) {
          pokemon.status.light = true
          pokemon.effects.add(EffectEnum.SHINING_RAY)
          const { baseAttackBonusPercent, abilityPower } =
            EffectConfigs.SHINING_RAY
          pokemon.addAttack(
            Math.ceil(pokemon.baseAtk * (baseAttackBonusPercent / 100)),
            pokemon,
            0,
            false
          )
          pokemon.addAbilityPower(abilityPower, pokemon, 0, false)
        }
        break

      case EffectEnum.LIGHT_PULSE:
        if (pokemon.inSpotlight) {
          pokemon.status.light = true
          pokemon.effects.add(EffectEnum.LIGHT_PULSE)
          const { baseAttackBonusPercent, abilityPower } =
            EffectConfigs.SHINING_RAY
          pokemon.addAttack(
            Math.ceil(pokemon.baseAtk * (baseAttackBonusPercent / 100)),
            pokemon,
            0,
            false
          )
          pokemon.addAbilityPower(abilityPower, pokemon, 0, false)
        }
        break

      case EffectEnum.ETERNAL_LIGHT:
        if (pokemon.inSpotlight) {
          pokemon.status.light = true
          pokemon.effects.add(EffectEnum.ETERNAL_LIGHT)
          const { baseAttackBonusPercent, abilityPower } =
            EffectConfigs.SHINING_RAY
          const { safeguardDurationSeconds, defenseBonusPercent } =
            EffectConfigs.ETERNAL_LIGHT
          pokemon.addAttack(
            Math.ceil(pokemon.baseAtk * (baseAttackBonusPercent / 100)),
            pokemon,
            0,
            false
          )
          pokemon.addAbilityPower(abilityPower, pokemon, 0, false)
          pokemon.status.triggerSafeguard(
            safeguardDurationSeconds * 1000,
            pokemon,
            pokemon
          )
          pokemon.addDefense(
            (defenseBonusPercent / 100) * pokemon.baseDef,
            pokemon,
            0,
            false
          )
          pokemon.addSpecialDefense(
            (defenseBonusPercent / 100) * pokemon.baseSpeDef,
            pokemon,
            0,
            false
          )
        }
        break

      case EffectEnum.MAX_ILLUMINATION:
        if (pokemon.inSpotlight) {
          pokemon.status.light = true
          pokemon.effects.add(EffectEnum.MAX_ILLUMINATION)
          const { baseAttackBonusPercent, abilityPower } =
            EffectConfigs.SHINING_RAY
          const { safeguardDurationSeconds, defenseBonusPercent } =
            EffectConfigs.ETERNAL_LIGHT
          pokemon.addAttack(
            Math.ceil(pokemon.baseAtk * (baseAttackBonusPercent / 100)),
            pokemon,
            0,
            false
          )
          pokemon.addAbilityPower(abilityPower, pokemon, 0, false)
          pokemon.status.triggerSafeguard(
            safeguardDurationSeconds * 1000,
            pokemon,
            pokemon
          )
          pokemon.addDefense(
            (defenseBonusPercent / 100) * pokemon.baseDef,
            pokemon,
            0,
            false
          )
          pokemon.addSpecialDefense(
            (defenseBonusPercent / 100) * pokemon.baseSpeDef,
            pokemon,
            0,
            false
          )
          pokemon.addShield(
            EffectConfigs.MAX_ILLUMINATION.shield,
            pokemon,
            0,
            false
          )
          pokemon.status.addResurrection(pokemon)
        }
        break

      case EffectEnum.QUICK_FEET:
        if (pokemon.hasSynergy(Synergy.WILD)) {
          pokemon.effects.add(EffectEnum.QUICK_FEET)
          pokemon.addSpeed(EffectConfigs.QUICK_FEET.speed, pokemon, 0, false)
        }
        break

      case EffectEnum.RUN_AWAY:
        if (pokemon.hasSynergy(Synergy.WILD)) {
          pokemon.effects.add(EffectEnum.RUN_AWAY)
          pokemon.addSpeed(EffectConfigs.RUN_AWAY.speed, pokemon, 0, false)
        }
        break

      case EffectEnum.HUSTLE:
        if (pokemon.hasSynergy(Synergy.WILD)) {
          pokemon.effects.add(EffectEnum.HUSTLE)
          const { baseAttackBonusPercent, speed } = EffectConfigs.HUSTLE
          pokemon.addAttack(
            Math.ceil((baseAttackBonusPercent / 100) * pokemon.baseAtk),
            pokemon,
            0,
            false
          )
          pokemon.addSpeed(speed, pokemon, 0, false)
        }
        break

      case EffectEnum.BERSERK:
        if (pokemon.hasSynergy(Synergy.WILD)) {
          pokemon.effects.add(EffectEnum.BERSERK)
          pokemon.effectsSet.add(wildBerserkEffect)
          const { baseAttackBonusPercent, speed } = EffectConfigs.HUSTLE
          pokemon.addAttack(
            Math.ceil((baseAttackBonusPercent / 100) * pokemon.baseAtk),
            pokemon,
            0,
            false
          )
          pokemon.addSpeed(speed, pokemon, 0, false)
        }
        break

      case EffectEnum.FLUID:
      case EffectEnum.SHAPELESS:
      case EffectEnum.ETHEREAL: {
        const activeSynergies = player?.synergies.countActiveSynergies() || 0
        const tier = SynergyTiers[Synergy.AMORPHOUS].indexOf(effect) + 1
        const speedFactor = AMORPHOUS_SPEED_BUFF_PER_SYNERGY_TIER[tier] ?? 0
        const hpFactor = AMORPHOUS_HP_BUFF_PER_SYNERGY_TIER[tier] ?? 0
        pokemon.effects.add(effect)
        pokemon.addSpeed(speedFactor * activeSynergies, pokemon, 0, false)
        pokemon.addMaxHP(hpFactor * activeSynergies, pokemon, 0, false)
        break
      }

      case EffectEnum.CURSE_OF_VULNERABILITY:
      case EffectEnum.CURSE_OF_WEAKNESS:
      case EffectEnum.CURSE_OF_TORMENT:
      case EffectEnum.CURSE_OF_FATE:
        if (pokemon.hasSynergy(Synergy.GHOST)) {
          pokemon.effects.add(effect)
          pokemon.addDodgeChance(
            SynergyConfigs.GHOST.effectChance.value / 100,
            pokemon,
            0,
            false
          )
        }
        break

      case EffectEnum.VICTINI_PASSIVE: {
        pokemon.effects.add(effect)
        pokemon.addDodgeChance(-1, pokemon, 0, false)
        break
      }

      case EffectEnum.GOOD_LUCK: {
        pokemon.effects.add(effect)
        pokemon.addLuck(20, pokemon, 0, false)
        break
      }

      case EffectEnum.WATER_SPRING: {
        pokemon.effectsSet.add(WaterSpringEffect)
        break
      }

      case EffectEnum.WINDY: {
        const nbFloatStones = player ? count(player.items, Item.FLOAT_STONE) : 0
        const { flyingSpeedBonus, speedBonus } = WeatherConfigs.WINDY
        const speedBuff = pokemon.hasSynergy(Synergy.FLYING)
          ? flyingSpeedBonus
          : speedBonus
        pokemon.addSpeed(
          speedBuff + nbFloatStones * 10,
          "environment",
          0,
          false
        )
        break
      }

      case EffectEnum.SNOW: {
        if (pokemon.hasSynergy(Synergy.ICE) === false) {
          const speedDebuff = WeatherConfigs.SNOW.speedReduction
          pokemon.addSpeed(-1 * speedDebuff, "environment", 0, false)
        }
        break
      }

      case EffectEnum.SMOG: {
        const opponentPlayer =
          pokemon.team === Team.BLUE_TEAM ? this.redPlayer : this.bluePlayer
        const nbSmellyClays = opponentPlayer
          ? count(opponentPlayer.items, Item.SMELLY_CLAY)
          : 0
        const dodge =
          WeatherConfigs.SMOG.accuracyReductionPercent / 100 -
          0.05 * nbSmellyClays
        pokemon.addDodgeChance(dodge, "environment", 0, false)
        break
      }

      case EffectEnum.NIGHT: {
        const nbBlackAugurite = player
          ? count(player.items, Item.BLACK_AUGURITE)
          : 0

        const critChance =
          WeatherConfigs.NIGHT.critChanceBonusPercent + 5 * nbBlackAugurite
        pokemon.addCritChance(critChance, "environment", 0, false)
        break
      }

      case EffectEnum.DROUGHT: {
        const nbHeatStones = player ? count(player.items, Item.HEAT_ROCK) : 0

        pokemon.addAttack(3 * nbHeatStones, "environment", 0, false)
        break
      }

      case EffectEnum.MURKY: {
        const player = pokemon.player
        const nbOddStones = player ? count(player.items, Item.ODD_KEYSTONE) : 0
        const reduction = pokemon.hasSynergy(Synergy.GHOST)
          ? 0
          : WeatherConfigs.MURKY.luckReduction
        const luckDebuff = 10 * nbOddStones - reduction
        pokemon.addLuck(luckDebuff, "environment", 0, false)
        break
      }

      case EffectEnum.MISTY: {
        const player = pokemon.player
        const nbMistStones = player ? count(player.items, Item.MIST_STONE) : 0
        if (nbMistStones > 0) {
          pokemon.addSpecialDefense(3 * nbMistStones, "environment", 0, false)
        }
        break
      }

      default:
        break
    }

    if (effect in SynergyEffects && pokemon.effects.has(effect)) {
      SynergyEffects[effect]!.forEach((effectOrEffectFn) => {
        if (typeof effectOrEffectFn === "function") {
          pokemon.effectsSet.add(effectOrEffectFn(effect))
        } else {
          pokemon.effectsSet.add(effectOrEffectFn)
        }
      })
    }
  }

  update(dt: number) {
    if (this.blueTeam.size === 0 || this.redTeam.size === 0) {
      this.onFinish()
    } else {
      this.commands.forEach((command) => command.update(dt))
      this.commands = this.commands.filter((command) => !command.executed)
    }

    this.blueTeam.forEach((pkm, key) => {
      this.blueDpsMeter
        .get(key)
        ?.update(
          pkm.physicalDamage,
          pkm.specialDamage,
          pkm.trueDamage,
          pkm.physicalDamageReduced,
          pkm.specialDamageReduced,
          pkm.shieldDamageTaken,
          pkm.healDone,
          pkm.shieldDone
        )

      pkm.update(dt, this.board, this.bluePlayer)
    })

    this.redTeam.forEach((pkm, key) => {
      this.redDpsMeter
        .get(key)
        ?.update(
          pkm.physicalDamage,
          pkm.specialDamage,
          pkm.trueDamage,
          pkm.physicalDamageReduced,
          pkm.specialDamageReduced,
          pkm.shieldDamageTaken,
          pkm.healDone,
          pkm.shieldDone
        )

      pkm.update(dt, this.board, this.redPlayer)
    })

    if (this.weather === Weather.STORM) {
      const { intervalMinMs, intervalMaxMs, lightningDamage } =
        WeatherConfigs.STORM
      this.stormLightningTimer -= dt
      if (this.stormLightningTimer <= 0 && !this.finished) {
        this.stormLightningTimer = randomBetween(intervalMinMs, intervalMaxMs)
        // trigger lightning
        const x = randomBetween(0, this.board.columns - 1)
        const y = randomBetween(0, this.board.rows - 1)
        //logger.debug('lightning at ' + x + ' ' + y)
        const pokemonOnCell = this.board.getEntityOnCell(x, y)
        if (pokemonOnCell) {
          const nbElectricQuartz = pokemonOnCell.player
            ? count(pokemonOnCell.player.items, Item.ELECTRIC_QUARTZ)
            : 0
          if (nbElectricQuartz > 0) {
            pokemonOnCell.addShield(
              50 * nbElectricQuartz,
              pokemonOnCell,
              0,
              false
            )
          }

          if (pokemonOnCell.hasSynergy(Synergy.ELECTRIC)) {
            const { speedBonus, shield } = EffectConfigs[EffectEnum.SUPERCHARGE]
            pokemonOnCell.status.addElectricField(pokemonOnCell)
            pokemonOnCell.addSpeed(speedBonus, pokemonOnCell, 0, false)
            pokemonOnCell.addShield(shield, pokemonOnCell, 0, false)
          } else {
            pokemonOnCell.handleDamage({
              damage: lightningDamage,
              board: this.board,
              attackType: AttackType.SPECIAL,
              attacker: null,
              effect: EffectEnum.LIGHTNING_STRIKE,
              shouldTargetGainMana: false
            })
          }
        }
        this.room.broadcast(Transfer.BOARD_EVENT, {
          simulationId: this.id,
          effect: EffectEnum.LIGHTNING_STRIKE,
          x,
          y
        })
      }
    }

    if (this.tidalWaveTimer > 0) {
      this.tidalWaveTimer -= dt
      if (this.tidalWaveTimer <= 0) {
        this.tidalWaveCounter++
        this.handleTidalWaveForTeam(Team.BLUE_TEAM)
        this.handleTidalWaveForTeam(Team.RED_TEAM)
        if (
          this.redEffects.has(EffectEnum.SURGE_SURFER) ||
          this.blueEffects.has(EffectEnum.SURGE_SURFER) ||
          this.tidalWaveCounter < 2
        ) {
          this.tidalWaveTimer =
            SynergyConfigs.AQUATIC.waveIntervalSeconds * 1000
        }
      }
    }

    if (this.boardBurnTimer > 0) {
      this.boardBurnTimer -= dt
      if (this.boardBurnTimer <= 0) {
        this.burnEntireBoard()
      }
    }

    this.broadcastDamage()
  }

  stop() {
    this.blueTeam.forEach((pokemon, key) => {
      // logger.debug('deleting ' + pokemon.name);
      // @ts-expect-error: entity shouldnt be used after simulation stop, so we can safely delete it
      delete pokemon.simulation // remove circular reference to help garbage collection
      this.blueTeam.delete(key)
    })

    this.redTeam.forEach((pokemon, key) => {
      // logger.debug('deleting ' + pokemon.name);
      // @ts-expect-error: entity shouldnt be used after simulation stop, so we can safely delete it
      delete pokemon.simulation // remove circular reference to help garbage collection
      this.redTeam.delete(key)
    })

    this.weather = Weather.NEUTRAL
    this.winnerId = ""
    this.room.broadcast(Transfer.SIMULATION_STOP)
    // @ts-expect-error: room shouldnt be used after simulation stop, so we can safely delete it
    delete this.room // remove circular reference to help garbage collection
  }

  onFinish() {
    this.finishedAt = Date.now()
    this.finished = true

    if (this.blueTeam.size === 0 && this.redTeam.size > 0) {
      this.winnerId = this.redPlayerId
    } else if (this.redTeam.size === 0 && this.blueTeam.size > 0) {
      this.winnerId = this.bluePlayerId
    }

    const winningTeam =
      this.winnerId === this.redPlayerId
        ? this.redTeam
        : this.winnerId === this.bluePlayerId
          ? this.blueTeam
          : null
    if (winningTeam) {
      winningTeam.forEach((p) => {
        const entity = p as PokemonEntity
        entity.status.clearNegativeStatus(entity)
        if (entity.status.resurrecting) {
          entity.status.resurrecting = false
          entity.resurrect()
        }
        if (!entity.status.tree) {
          setTimeout(
            () => (entity.action = PokemonActionState.HOP),
            randomBetween(0, 800)
          )
        }
      })
    }

    // Handle battle results and rewards for both players
    const playersToProcess = [
      {
        player: this.redPlayer,
        playerId: this.redPlayerId,
        opponentTeam: this.blueTeam,
        opponentPlayer: this.bluePlayer,
        opponentPlayerId: this.bluePlayerId
      },
      {
        player: this.bluePlayer,
        playerId: this.bluePlayerId,
        opponentTeam: this.redTeam,
        opponentPlayer: this.redPlayer,
        opponentPlayerId: this.redPlayerId
      }
    ]

    for (const {
      player,
      playerId,
      opponentTeam,
      opponentPlayer,
      opponentPlayerId
    } of playersToProcess) {
      /*logger.debug(
        `Processing results for player ${playerId} in simulation ${this.id} (stage: ${this.stageLevel}, ${player?.name} vs ${opponentPlayer?.name})`,
        {
          playerId,
          opponentPlayerId,
          noPlayer: !player,
          isGhostOpponent: playerId === this.bluePlayerId && this.isGhostBattle,
          isGhostPlayer: this.id !== player?.simulationId
        }
      )*/
      const isPVEPlayer = playerId === "pve" || !player
      if (isPVEPlayer) continue
      const isGhostPlayer = this.id !== player.simulationId
      const isGhostOpponent =
        playerId === this.bluePlayerId && this.isGhostBattle
      const isPvE = opponentPlayerId === "pve"
      const battleResult =
        this.winnerId === playerId
          ? BattleResult.WIN
          : this.winnerId === opponentPlayerId
            ? BattleResult.DEFEAT
            : BattleResult.DRAW

      // Add battle result
      if (!isGhostPlayer) {
        player.addBattleResult(
          player.opponentId,
          player.opponentName,
          battleResult,
          player.opponentAvatar,
          this.weather
        )

        // Compute streak
        if (!isPvE) {
          const previousBattleResult = player.history
            .filter(
              (stage) =>
                stage.id !== "pve" && stage.result !== BattleResult.DRAW
            )
            .map((stage) => stage.result)
            .at(-2)
          if (battleResult === BattleResult.DRAW) {
            // preserve existing streak but lose HP
          } else if (battleResult !== previousBattleResult) {
            // reset streak
            player.streak = 0
          } else {
            player.streak += 1
          }
        }
      }

      const client = this.room.clients.find((cli) => cli.auth.uid === playerId)

      // Handle win/loss outcomes
      if (this.winnerId === playerId) {
        // WIN
        if (!isPvE && !isGhostPlayer) {
          // no extra gold from PvE wins
          const canClaimLeadersCrest =
            !isGhostOpponent &&
            (opponentPlayer?.items.includes(Item.LEADERS_CREST) ?? false)
          const moneyGain = canClaimLeadersCrest ? 5 : 1
          player.addMoney(moneyGain, true, null)
          client?.send(Transfer.PLAYER_INCOME, moneyGain)
          if (canClaimLeadersCrest && opponentPlayer) {
            removeFromArray(opponentPlayer.items, Item.LEADERS_CREST)
            if (player.items.includes(Item.LEADERS_CREST) === false) {
              player.items.push(Item.LEADERS_CREST)
            }
          }
        }
      } else {
        // LOSE
        const playerDamage = this.room.computeRoundDamage(
          opponentTeam,
          this.stageLevel,
          opponentPlayer
        )

        if (
          !isGhostPlayer &&
          !(this.room.state.gameMode === GameMode.DOUBLE_UP && !isPvE)
        ) {
          player.life -= playerDamage
          player.roundDamages.push(playerDamage)
          if (playerDamage > 0) {
            client?.send(Transfer.PLAYER_DAMAGE, playerDamage)
          }
        }
        if (opponentPlayer && !isGhostOpponent) {
          opponentPlayer.gameStats.totalPlayerDamageDealt += playerDamage
          if (
            opponentPlayer.items.includes(Item.MISSION_ORDER_RED) &&
            opponentPlayer.gameStats.totalPlayerDamageDealt >= 100
          ) {
            opponentPlayer.completeMissionOrder(Item.MISSION_ORDER_RED)
          }
        }
      }

      // Handle weather rock collection
      if (
        this.weather !== Weather.NEUTRAL &&
        player.synergies.hasSynergyActive(Synergy.ROCK) &&
        !isGhostPlayer &&
        !isPvE // No weather rocks collected for PvE rounds
      ) {
        const rockCollected = WeatherRocksByWeather.get(this.weather)
        if (rockCollected) {
          player.weatherRocks.push(rockCollected)
          if (player.weatherRocks.length > 3) {
            player.weatherRocks.shift()
          }
          player.updateWeatherRocks()
        }
      }
    }

    this.room.rankPlayers()
  }

  applyCurse(effect: EffectEnum, opponentTeamNumber: number) {
    const team =
      opponentTeamNumber === Team.RED_TEAM ? this.blueTeam : this.redTeam
    const opponentTeam =
      opponentTeamNumber === Team.BLUE_TEAM ? this.blueTeam : this.redTeam
    const opponentsCursable = shuffleArray([...opponentTeam.values()]).filter(
      (p) => p.hp > 0
    ) as PokemonEntity[]
    const curser = schemaValues(team).find((e) => e.hasSynergy(Synergy.GHOST))
    // the curser is not important, we just need a reference to an opponent for stat debuffs
    if (!curser) return

    if (effect === EffectEnum.CURSE_OF_VULNERABILITY) {
      const highestDef = Math.max(
        ...opponentsCursable.map((p) => p.def + p.speDef)
      )
      const enemyWithHighestDef = pickRandomIn(
        opponentsCursable.filter((p) => p.def + p.speDef === highestDef)
      )
      if (enemyWithHighestDef) {
        const { defenseReduction } = EffectConfigs.CURSE_OF_VULNERABILITY
        enemyWithHighestDef.addDefense(-defenseReduction, curser, 0, false)
        enemyWithHighestDef.addSpecialDefense(
          -defenseReduction,
          curser,
          0,
          false
        )
        enemyWithHighestDef.status.curseVulnerability = true
        enemyWithHighestDef.status.triggerFlinch(30000, enemyWithHighestDef)
      }
    }

    if (effect === EffectEnum.CURSE_OF_WEAKNESS) {
      const highestAtk = Math.max(...opponentsCursable.map((p) => p.atk))
      const enemyWithHighestAtk = pickRandomIn(
        opponentsCursable.filter((p) => p.atk === highestAtk)
      )
      if (enemyWithHighestAtk) {
        const { attackReductionPercent } = EffectConfigs.CURSE_OF_WEAKNESS
        enemyWithHighestAtk.addAttack(
          Math.round(-(attackReductionPercent / 100) * enemyWithHighestAtk.atk),
          curser,
          0,
          false
        )
        enemyWithHighestAtk.status.curseWeakness = true
        enemyWithHighestAtk.status.triggerParalysis(
          30000,
          enemyWithHighestAtk,
          null
        )
      }
    }

    if (effect === EffectEnum.CURSE_OF_TORMENT) {
      const highestAP = Math.max(...opponentsCursable.map((p) => p.ap))
      const enemyWithHighestAP = pickRandomIn(
        opponentsCursable.filter((p) => p.ap === highestAP)
      )
      if (enemyWithHighestAP) {
        const { abilityPowerReduction } = EffectConfigs.CURSE_OF_TORMENT
        enemyWithHighestAP.addAbilityPower(
          -abilityPowerReduction,
          curser,
          0,
          false
        )
        enemyWithHighestAP.status.curseTorment = true
        enemyWithHighestAP.status.triggerFatigue(
          30000,
          enemyWithHighestAP,
          null
        )
      }
    }

    if (effect === EffectEnum.CURSE_OF_FATE) {
      const strongestEnemy = getStrongestUnit(opponentsCursable)
      if (strongestEnemy) {
        strongestEnemy.status.curseFate = true
        strongestEnemy.status.triggerCurse(
          EffectConfigs.CURSE_OF_FATE.koDelaySeconds * 1000,
          strongestEnemy
        )
      }
    }
  }

  addPikachuSurferToBoard(team: Team) {
    const player = team === Team.RED_TEAM ? this.redPlayer : this.bluePlayer
    const pikachuSurfer = PokemonFactory.createPokemonFromName(
      Pkm.PIKACHU_SURFER,
      player
    )
    if (player) player.pokemonsPlayed.add(Pkm.PIKACHU_SURFER)
    const coord = this.getFirstFreeCell(team)
    if (coord) {
      this.addPokemon(pikachuSurfer, coord.x, coord.y, team, true)
    }
  }

  handleTidalWaveForTeam(team: Team) {
    const effects = team === Team.RED_TEAM ? this.redEffects : this.blueEffects

    const tidalWaveLevel =
      effects.has(EffectEnum.WATER_VEIL) || effects.has(EffectEnum.SURGE_SURFER)
        ? 3
        : effects.has(EffectEnum.HYDRATION)
          ? 2
          : effects.has(EffectEnum.SWIFT_SWIM)
            ? 1
            : 0

    const shouldTrigger =
      (tidalWaveLevel > 0 && this.tidalWaveCounter === 1) ||
      (tidalWaveLevel === 3 && this.tidalWaveCounter === 2) ||
      effects.has(EffectEnum.SURGE_SURFER)

    if (shouldTrigger) {
      this.triggerTidalWave(team, tidalWaveLevel)
      if (effects.has(EffectEnum.SURGE_SURFER) && this.tidalWaveCounter === 1) {
        this.addPikachuSurferToBoard(team)
      }
    }
  }

  triggerTidalWave(
    team: Team,
    tidalWaveLevel: number,
    healAll: boolean = false
  ) {
    const { healingPercentPerLevel, damagePercentPerLevel } =
      EffectConfigs.TIDAL_WAVE
    const isRed = team === Team.RED_TEAM
    const orientation = isRed ? Orientation.DOWN : Orientation.UP
    this.broadcastToSpectators(Transfer.ABILITY, {
      id: this.id,
      skill: "TIDAL_WAVE",
      positionX: 0,
      positionY: 0,
      targetX: 0,
      targetY: tidalWaveLevel - 1,
      orientation
    })
    this.broadcastToSpectators(Transfer.CLEAR_BOARD, {
      simulationId: this.id
    })

    const rowRange = isRed
      ? [...Array(this.board.rows).keys()]
      : [...Array(this.board.rows).keys()].reverse()

    const targetsHit = new Set<PokemonEntity>() // a unit can move to a cell not visited yet
    for (const y of rowRange) {
      for (let x = 0; x < this.board.columns; x++) {
        const pokemonHit = this.board.getEntityOnCell(x, y)
        this.board.clearBoardEffect(x, y, this) // clear all effects
        if (pokemonHit && !targetsHit.has(pokemonHit)) {
          targetsHit.add(pokemonHit)
          if (pokemonHit.team === team) {
            pokemonHit.status.clearNegativeStatus(pokemonHit)
            if (pokemonHit.hasSynergy(Synergy.AQUATIC) || healAll) {
              pokemonHit.handleHeal(
                tidalWaveLevel *
                  (healingPercentPerLevel / 100) *
                  pokemonHit.maxHP,
                EffectEnum.TIDAL_WAVE,
                0,
                false
              )
            }
          } else {
            pokemonHit.handleDamage({
              damage:
                tidalWaveLevel *
                (damagePercentPerLevel / 100) *
                pokemonHit.maxHP,
              board: this.board,
              attackType: AttackType.TRUE,
              attacker: null,
              effect: EffectEnum.TIDAL_WAVE,
              shouldTargetGainMana: false
            })

            let newY = y
            if (isRed) {
              while (
                newY > 0 &&
                this.board.getEntityOnCell(x, newY - 1) === undefined
              ) {
                newY--
              }
            } else {
              while (
                newY < this.board.rows - 1 &&
                this.board.getEntityOnCell(x, newY + 1) === undefined
              ) {
                newY++
              }
            }
            if (newY !== y) {
              pokemonHit.moveTo(x, newY, this.board, true) // push enemies away
              pokemonHit.cooldown = EffectConfigs.TIDAL_WAVE.knockbackDelayMs
            }
          }

          if (pokemonHit.items.has(Item.SURFBOARD)) {
            const surf = AbilityStrategies[Ability.SURF] as SurfStrategy
            surf.process(
              pokemonHit,
              this.board,
              null,
              false,
              false,
              tidalWaveLevel
            )
          }

          if (pokemonHit.passive === Passive.PIKACHU_SURFER) {
            pokemonHit.addPP(pokemonHit.maxPP, pokemonHit, 0, false)
          }
        }
      }
    }
  }

  burnEntireBoard() {
    this.broadcastToSpectators(Transfer.ABILITY, {
      id: this.id,
      skill: "BOARD_BURN"
    })
    const { speedBuff } = EffectConfigs[EffectEnum.DESOLATE_LAND]
    for (const team of [this.blueTeam, this.redTeam]) {
      team.forEach((pokemon) => {
        pokemon.status.triggerBurn(45000, pokemon, null)
        if (pokemon.effects.has(EffectEnum.DESOLATE_LAND)) {
          pokemon.addSpeed(speedBuff, "environment", 0, false)
        }
      })
    }
  }

  hasPokemonId(pokemonId: string): boolean {
    return this.blueTeam.has(pokemonId) || this.redTeam.has(pokemonId)
  }
}
