import { SetSchema } from "@colyseus/schema"
import { createSlice, type PayloadAction } from "@reduxjs/toolkit"
import {
  ExpTable,
  NB_LEGENDARY_PROPOSITIONS,
  StageDuration
} from "../../../config"
import type { AtlasNodeId } from "../../../config/game/atlas"
import type Simulation from "../../../core/simulation"
import type Player from "../../../models/colyseus-models/player"
import { PokemonCustoms } from "../../../models/colyseus-models/pokemon-customs"
import Synergies from "../../../models/colyseus-models/synergies"
import type {
  Emotion,
  IAtlasManager,
  IDps,
  IExperienceManager,
  IPlayer,
  ISimulation
} from "../../../types"
import { GameMode, GamePhaseState, Team } from "../../../types/enum/Game"
import type { Item } from "../../../types/enum/Item"
import type { Pkm, PkmProposition } from "../../../types/enum/Pokemon"
import type { SpecialGameRule } from "../../../types/enum/SpecialGameRule"
import type { Synergy } from "../../../types/enum/Synergy"
import { Weather } from "../../../types/enum/Weather"
import type { ILeaderboardInfo } from "../../../types/interfaces/LeaderboardInfo"
import { schemaEntries, schemaValues } from "../../../utils/schemas"
import type { NextFight } from "../models/matchup-odds"
import { getGameScene } from "../pages/game"

// Plain, serializable copy of the player's AtlasManager schema.
// Never store or spread Colyseus schema instances in the redux state:
// their synced fields are prototype accessors backed by internal symbol keys
export interface AtlasManagerState {
  emera: number
  unlockedNodes: AtlasNodeId[]
  legendaries: (PkmProposition | "")[]
  symbols: Synergy[]
}

export interface GameStateStore {
  afterGameId: string
  gameMode: GameMode
  phaseDuration: number
  roundTime: number
  phase: GamePhaseState
  players: Player[]
  simulations: ISimulation[]
  stageLevel: number
  noElo: boolean
  specialGameRule: SpecialGameRule | null
  playerIdSpectated: string
  simulationIdSpectated: string
  teamSpectated: Team
  synergiesSpectated: [Synergy, number][]
  money: number
  interest: number
  maxInterest: number
  streak: number
  shopFreeRolls: number
  shopLocked: boolean
  experienceManager: IExperienceManager
  atlasManager: AtlasManagerState
  shop: Pkm[]
  itemsProposition: Item[]
  pokemonsProposition: PkmProposition[]
  weather: Weather
  blueDpsMeter: IDps[]
  redDpsMeter: IDps[]
  emotesUnlocked: Emotion[]
  additionalPokemons: Pkm[]
  podium: ILeaderboardInfo[]
  spectatorCount: number
  atlasVisible: boolean
  nextFight: NextFight | null
  finishedFightPlayerIds: string[]
}

const initialState: GameStateStore = {
  afterGameId: "",
  gameMode: GameMode.CUSTOM_LOBBY,
  phaseDuration: StageDuration[1],
  roundTime: StageDuration[1],
  phase: GamePhaseState.PICK,
  players: [] as Player[],
  simulations: [] as Simulation[],
  stageLevel: 0,
  weather: Weather.NEUTRAL,
  noElo: false,
  playerIdSpectated: "",
  simulationIdSpectated: "",
  teamSpectated: Team.BLUE_TEAM,
  synergiesSpectated: [] as [Synergy, number][],
  money: 5,
  interest: 0,
  maxInterest: 5,
  streak: 0,
  shopFreeRolls: 0,
  shopLocked: false,
  experienceManager: {
    level: 2,
    experience: 0,
    expNeeded: ExpTable[2],
    maxLevel: 9
  },
  atlasManager: {
    emera: 0,
    unlockedNodes: ["root"],
    legendaries: Array.from(
      { length: NB_LEGENDARY_PROPOSITIONS },
      () => "" as const
    ),
    symbols: []
  },
  shop: [] as Pkm[],
  itemsProposition: [] as Item[],
  pokemonsProposition: [] as Pkm[],
  blueDpsMeter: [] as IDps[],
  redDpsMeter: [] as IDps[],
  emotesUnlocked: [],
  additionalPokemons: [] as Pkm[],
  specialGameRule: null,
  podium: [] as ILeaderboardInfo[],
  spectatorCount: 0,
  atlasVisible: false,
  nextFight: null,
  finishedFightPlayerIds: []
}

const gameSlice = createSlice({
  name: "game",
  initialState: initialState,
  reducers: {
    setRoundTime: (state, action: PayloadAction<number>) => {
      if (action.payload > state.roundTime) state.phaseDuration = action.payload
      state.roundTime = action.payload
    },
    setAfterGameId: (state, action: PayloadAction<string>) => {
      state.afterGameId = action.payload
    },
    setPhase: (state, action: PayloadAction<GamePhaseState>) => {
      state.phase = action.payload
    },
    setStageLevel: (state, action: PayloadAction<number>) => {
      state.stageLevel = action.payload
    },
    setNoELO: (state, action: PayloadAction<boolean>) => {
      state.noElo = action.payload
    },
    setSpecialGameRule: (
      state,
      action: PayloadAction<SpecialGameRule | null>
    ) => {
      state.specialGameRule = action.payload
    },
    addPlayer: (state, action: PayloadAction<Player>) => {
      // There are reactivity issues when using directly the Colyseus Schema classes within React
      // the json-clone calls toJSON() on the schemas, which converts some SetSchemas to arrays and MapSchemas to plain objects
      // This is not ideal but at least reactivity works. This needs to be further investigated.
      const clone = JSON.parse(JSON.stringify(action.payload)) as Player

      // rebuild custom classes to have access to the methods
      clone.pokemonCustoms = new PokemonCustoms(
        new Map(
          Object.entries(clone.pokemonCustoms ?? {}) as [string, number][]
        )
      )
      clone.synergies = new Synergies(
        new Map(Object.entries(clone.synergies ?? {}) as [Synergy, number][])
      )

      if (action.payload.board) clone.board = action.payload.board
      // the json-clone also flattens PokemonCustoms' MapSchema
      if (action.payload.pokemonCustoms) {
        clone.pokemonCustoms = action.payload.pokemonCustoms
      }
      if (action.payload.atlasManager.unlockedNodes) {
        clone.atlasManager.unlockedNodes = new SetSchema<AtlasNodeId>(
          schemaValues(clone.atlasManager.unlockedNodes)
        )
      }

      const index = state.players.findIndex((p) => p.id === clone.id)
      if (index >= 0) {
        // a replay seek re-fires onAdd, so replace rather than push (avoids duplicate players)
        state.players[index] = clone
      } else {
        state.players.push(clone)
      }
    },
    removePlayer: (state, action: PayloadAction<IPlayer>) => {
      state.players = state.players.filter((p) => p.id !== action.payload.id)
    },
    setMoney: (state, action: PayloadAction<number>) => {
      state.money = action.payload
    },
    setInterest: (state, action: PayloadAction<number>) => {
      state.interest = action.payload
    },
    setMaxInterest: (state, action: PayloadAction<number>) => {
      state.maxInterest = action.payload
    },
    setStreak: (state, action: PayloadAction<number>) => {
      state.streak = action.payload
    },
    setShopLocked: (state, action: PayloadAction<boolean>) => {
      state.shopLocked = action.payload
    },
    setShopFreeRolls: (state, action: PayloadAction<number>) => {
      state.shopFreeRolls = action.payload
    },
    updateExperienceManager: (
      state,
      action: PayloadAction<IExperienceManager>
    ) => {
      // copy field by field into a plain object: never store or spread the schema
      const { experience, expNeeded, level, maxLevel } = action.payload
      state.experienceManager = { experience, expNeeded, level, maxLevel }
    },
    updateAtlasManager: (state, action: PayloadAction<IAtlasManager>) => {
      // copy field by field into a plain object: never store or spread the schema
      const { emera, unlockedNodes, legendaries, symbols } = action.payload
      state.atlasManager = {
        emera,
        unlockedNodes: schemaValues(unlockedNodes),
        legendaries: schemaValues(legendaries),
        symbols: schemaValues(symbols)
      }
    },
    changePlayer: (
      state,
      action: PayloadAction<{ id: string; field: string; value: any }>
    ) => {
      const index = state.players.findIndex((e) => action.payload.id == e.id)
      if (index >= 0) {
        state.players[index][action.payload.field] = action.payload.value
      } else {
        console.error(
          `changePlayer: Player not found ${action.payload.id} in ${state.players.map((p) => p.id)}`
        )
      }
    },
    changeShop: (
      state,
      action: PayloadAction<{ index: number; value: Pkm }>
    ) => {
      state.shop[action.payload.index] = action.payload.value
    },
    refreshShopUI: (state) => {
      state.shop = state.shop.slice()
    },
    setItemsProposition: (state, action: PayloadAction<Item[]>) => {
      state.itemsProposition = action.payload
    },
    setPokemonProposition: (state, action: PayloadAction<PkmProposition[]>) => {
      state.pokemonsProposition = action.payload
    },
    setAdditionalPokemons: (state, action: PayloadAction<Pkm[]>) => {
      state.additionalPokemons = action.payload
    },
    setSynergies: (
      state,
      action: PayloadAction<{ value: Synergies; id: string }>
    ) => {
      if (state.playerIdSpectated === action.payload.id) {
        state.synergiesSpectated = Array.from(action.payload.value)
      }

      const playerToUpdate = state.players.findIndex(
        (player) => player.id === action.payload.id
      )

      if (playerToUpdate !== -1) {
        state.players.at(playerToUpdate)!.synergies = new Synergies(
          new Map(schemaEntries(action.payload.value))
        )
      }
    },
    setLife: (state, action: PayloadAction<{ value: number; id: string }>) => {
      getGameScene()?.board?.updateAvatarLife(
        action.payload.id,
        action.payload.value
      )
    },
    setLoadingProgress: (
      state,
      action: PayloadAction<{ value: number; id: string }>
    ) => {
      const player = state.players.find((p) => p.id === action.payload.id)
      if (player) {
        player.loadingProgress = action.payload.value
      }
    },
    setGameMode: (state, action: PayloadAction<GameMode>) => {
      state.gameMode = action.payload
    },
    setWeather: (
      state,
      action: PayloadAction<{ value: Weather; id: string }>
    ) => {
      if (state.simulationIdSpectated === action.payload.id) {
        state.weather = action.payload.value
      }
    },
    setSimulation: (state, action: PayloadAction<Simulation>) => {
      if (
        state.playerIdSpectated === action.payload.bluePlayerId ||
        state.playerIdSpectated === action.payload.redPlayerId
      ) {
        state.simulationIdSpectated = action.payload.id
        state.teamSpectated =
          state.playerIdSpectated === action.payload.bluePlayerId
            ? Team.BLUE_TEAM
            : Team.RED_TEAM
        state.weather = action.payload.weather
        state.blueDpsMeter = [] as IDps[]
        state.redDpsMeter = [] as IDps[]
        action.payload.blueDpsMeter.forEach((dps) => {
          state.blueDpsMeter.push(structuredClone(dps))
        })
        action.payload.redDpsMeter.forEach((dps) => {
          state.redDpsMeter.push(structuredClone(dps))
        })
      }
    },
    setPlayer: (state, action: PayloadAction<Player>) => {
      state.playerIdSpectated = action.payload.id
      state.simulationIdSpectated = action.payload.simulationId
      state.teamSpectated = action.payload.team
      state.synergiesSpectated = Array.from(action.payload.synergies)
    },
    addDpsMeter: (
      state,
      action: PayloadAction<{ value: IDps; team: Team; id: string }>
    ) => {
      const { value, team, id } = action.payload
      const dpsMeter =
        team === Team.BLUE_TEAM ? state.blueDpsMeter : state.redDpsMeter
      if (
        state.simulationIdSpectated === id &&
        dpsMeter.find((d) => d.id == value.id) === undefined
      ) {
        dpsMeter.push(structuredClone(value))
      }
    },

    changeDpsMeter: (
      state,
      action: PayloadAction<{
        id: string
        team: Team
        field: string
        value: string | number
        simulationId: string
      }>
    ) => {
      const { value, field, team, id, simulationId } = action.payload
      const dpsMeter =
        team === Team.BLUE_TEAM ? state.blueDpsMeter : state.redDpsMeter
      if (state.simulationIdSpectated === simulationId) {
        const index = dpsMeter.findIndex((e) => id == e.id)
        if (index >= 0) {
          dpsMeter[index][field] = value
        }
      }
    },

    removeDpsMeter: (
      state,
      action: PayloadAction<{ id: string; team: Team; simulationId: string }>
    ) => {
      const { id, team, simulationId } = action.payload
      if (state.simulationIdSpectated === simulationId) {
        if (team === Team.BLUE_TEAM)
          state.blueDpsMeter = state.blueDpsMeter.filter((dps) => dps.id !== id)
        if (team === Team.RED_TEAM)
          state.redDpsMeter = state.redDpsMeter.filter((dps) => dps.id !== id)
      }
    },

    setEmotesUnlocked: (state, action: PayloadAction<string>) => {
      state.emotesUnlocked = action.payload.split(",") as Emotion[]
    },

    setPodium(state, action: PayloadAction<ILeaderboardInfo[]>) {
      state.podium = action.payload
    },

    setSpectatorCount: (state, action: PayloadAction<number>) => {
      state.spectatorCount = action.payload
    },

    setAtlasVisible: (state, action: PayloadAction<boolean>) => {
      state.atlasVisible = action.payload
    },

    setNextFight: (state, action: PayloadAction<NextFight | null>) => {
      state.nextFight = action.payload
    },

    setFinishedFightPlayerIds: (state, action: PayloadAction<string[]>) => {
      state.finishedFightPlayerIds = action.payload
    },

    leaveGame: () => initialState
  }
})

export const {
  setSimulation,
  setAdditionalPokemons,
  setPokemonProposition,
  setEmotesUnlocked,
  leaveGame,
  removeDpsMeter,
  changeDpsMeter,
  addDpsMeter,
  setLoadingProgress,
  setPlayer,
  setLife,
  setSynergies,
  setGameMode,
  setRoundTime,
  setAfterGameId,
  setPhase,
  setStageLevel,
  setWeather,
  setNoELO,
  setSpecialGameRule,
  addPlayer,
  removePlayer,
  updateExperienceManager,
  updateAtlasManager,
  setStreak,
  setInterest,
  setMaxInterest,
  setMoney,
  setShopFreeRolls,
  setShopLocked,
  changePlayer,
  changeShop,
  refreshShopUI,
  setItemsProposition,
  setPodium,
  setSpectatorCount,
  setAtlasVisible,
  setNextFight,
  setFinishedFightPlayerIds
} = gameSlice.actions

export default gameSlice.reducer
