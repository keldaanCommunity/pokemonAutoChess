/**
 * Shared helpers for simulation tests (node:test).
 *
 * `createTestBattle()` builds a *real* Simulation (real board, real
 * addPokemon / synergy / item hooks) with real Player and GameState objects.
 * Only the Colyseus room is faked: broadcasts are recorded and the clock is
 * driven manually through `advance()` / `runSimulation()`.
 *
 * Two ways to put pokemons in the fight:
 * - `blue` / `red` options: the pokemons are placed on the players' boards
 *   *before* the simulation starts, like in a real game (synergies, items,
 *   beforeSimulationStart and OnSimulationStart hooks all apply);
 * - `spawn()`: adds a pokemon directly to a running simulation.
 *
 * See TESTING.md for where to put a test and how to write one.
 */
import type { Client } from "colyseus"
import { BOARD_WIDTH } from "../config"
import Player from "../models/colyseus-models/player"
import type { Pokemon } from "../models/colyseus-models/pokemon"
import PokemonFactory from "../models/pokemon-factory"
import {
  OnDragDropItemCommand,
  onPokemonChangePosition
} from "../rooms/commands/game-commands"
import type GameRoom from "../rooms/game-room"
import GameState from "../rooms/states/game-state"
import { Role, Transfer } from "../types"
import type { Ability } from "../types/enum/Ability"
import { AttackType, GameMode, Team } from "../types/enum/Game"
import type { Item } from "../types/enum/Item"
import { Pkm } from "../types/enum/Pokemon"
import { Weather } from "../types/enum/Weather"
import { schemaValues } from "../utils/schemas"
import { equipItems } from "./effects/equip-items"
import type { PokemonEntity } from "./pokemon-entity"
import Simulation from "./simulation"

export interface RecordedBroadcast {
  type: string
  data: unknown
}

interface PendingTimer {
  at: number
  callback: () => void
  cleared: boolean
}

export interface BoardPokemonSetup {
  name: Pkm
  /**
   * player board coordinates: x in 0..7, y in 0..3 (row 0 is the bench, row 1
   * is the front)
   */
  x: number
  y: number
  items?: Item[]
  /** dishes waiting to be eaten when the fight starts */
  dishes?: Item[]
  stars?: number
}

export interface TestBattleOptions {
  weather?: Weather
  stageLevel?: number
  blue?: BoardPokemonSetup[]
  red?: BoardPokemonSetup[]
  /** runs once the boards are set, before the fight: like the pick phase */
  beforeFight?: (bluePlayer: Player, redPlayer: Player) => void
}

export interface SpawnOptions {
  items?: Item[]
  stars?: number
  ap?: number
}

/** A real GameState, as created for a custom lobby game. */
export function createTestGameState(): GameState {
  const state = new GameState(
    "test-preparation",
    "test-game",
    true,
    GameMode.CUSTOM_LOBBY,
    null,
    null,
    null
  )
  state.time = 0
  return state
}

/**
 * Puts a new unit on a player's board, with its items and dishes, as if the
 * player had placed it there. The synergies are not updated.
 */
export function addToBoard(player: Player, setup: BoardPokemonSetup): Pokemon {
  const pokemon = PokemonFactory.createPokemonFromName(setup.name, player)
  if (setup.stars) pokemon.stars = setup.stars
  pokemon.positionX = setup.x
  pokemon.positionY = setup.y
  player.board.set(pokemon.id, pokemon)
  if (setup.items) equipItems(pokemon, setup.items, player)
  setup.dishes?.forEach((dish) => pokemon.dishes.add(dish))
  return pokemon
}

/** A real Player, registered in `state.players`. */
export function createTestPlayer(state: GameState, id: string): Player {
  const player = new Player(
    id,
    id,
    1000,
    0,
    "0019/Normal",
    false,
    1,
    new Map(),
    "",
    Role.BASIC,
    state
  )
  state.players.set(id, player)
  return player
}

export function createTestBattle(options: TestBattleOptions = {}) {
  const state = createTestGameState()
  const bluePlayer = createTestPlayer(state, "blue-player")
  const redPlayer = createTestPlayer(state, "red-player")

  const placeOnBoard = (player: Player, setups: BoardPokemonSetup[] = []) => {
    setups.forEach((setup) => addToBoard(player, setup))
    player.updateSynergies()
  }
  placeOnBoard(bluePlayer, options.blue)
  placeOnBoard(redPlayer, options.red)
  options.beforeFight?.(bluePlayer, redPlayer)

  const broadcasts: RecordedBroadcast[] = []
  const timers: PendingTimer[] = []
  let now = 0

  const room = {
    state,
    clients: [],
    clock: {
      get currentTime() {
        return now
      },
      setTimeout(callback: () => void, delay: number) {
        const timer = { at: now + delay, callback, cleared: false }
        timers.push(timer)
        return {
          clear() {
            timer.cleared = true
          }
        }
      }
    },
    broadcast(type: string, data: unknown) {
      broadcasts.push({ type, data })
    },
    spawnOnBench() {},
    checkEvolutionsAfterPokemonAcquired() {
      return false
    },
    computeRoundDamage() {
      return 0
    },
    rankPlayers() {}
  } as unknown as GameRoom

  const simulation = new Simulation(
    "test-simulation",
    room,
    bluePlayer,
    redPlayer,
    options.stageLevel ?? 10,
    options.weather ?? Weather.NEUTRAL
  )
  simulation.broadcastToSpectators = (type, data) => {
    broadcasts.push({ type, data })
  }
  state.simulations.set(simulation.id, simulation)
  bluePlayer.simulationId = simulation.id
  redPlayer.simulationId = simulation.id

  /** Puts a new pokemon on the battle board (board coordinates, y in 0..5). */
  function spawn(
    name: Pkm,
    x: number,
    y: number,
    team: Team,
    spawnOptions: SpawnOptions = {}
  ): PokemonEntity {
    const player = team === Team.BLUE_TEAM ? bluePlayer : redPlayer
    const pokemon: Pokemon = PokemonFactory.createPokemonFromName(name, player)
    if (spawnOptions.stars) pokemon.stars = spawnOptions.stars
    spawnOptions.items?.forEach((item) => pokemon.items.add(item))
    const entity = simulation.addPokemon(pokemon, x, y, team)
    if (spawnOptions.ap !== undefined) entity.ap = spawnOptions.ap
    return entity
  }

  /** The units of each team in the fight, in the order they were added. */
  const blueUnits = () => schemaValues(simulation.blueTeam)
  const redUnits = () => schemaValues(simulation.redTeam)
  const units = () => [...blueUnits(), ...redUnits()]

  /**
   * Deals damage to a unit, from no attacker, through the real damage code:
   * shields, death and the effects of a knock out all apply.
   */
  function damage(
    unit: PokemonEntity,
    amount: number,
    attackType = AttackType.TRUE
  ) {
    return unit.handleSpecialDamage(
      amount,
      simulation.board,
      attackType,
      null,
      false
    )
  }

  /** Deals just enough true damage to knock a unit out. */
  const knockOut = (unit: PokemonEntity) => damage(unit, unit.hp + unit.shield)

  /**
   * Advances time without running the units' AI: only delayed commands
   * (simulation-level and per-entity) and room clock timers are executed.
   */
  function advance(ms: number, step = 50) {
    for (let elapsed = 0; elapsed < ms; elapsed += step) {
      now += step
      state.time += step
      simulation.commands.forEach((command) => command.update(step))
      simulation.commands = simulation.commands.filter((c) => !c.executed)
      for (const team of [simulation.blueTeam, simulation.redTeam]) {
        team.forEach((entity) => entity.state.updateCommands(entity, step))
      }
      const due = timers.filter((t) => !t.cleared && t.at <= now)
      due.forEach((timer) => {
        timer.cleared = true
        timer.callback()
      })
    }
  }

  /** Runs the full simulation loop (AI, attacks, abilities) for `ms`. */
  function runSimulation(ms: number, step = 50) {
    for (
      let elapsed = 0;
      elapsed < ms && !simulation.finished;
      elapsed += step
    ) {
      now += step
      state.time += step
      simulation.update(step)
      const due = timers.filter((t) => !t.cleared && t.at <= now)
      due.forEach((timer) => {
        timer.cleared = true
        timer.callback()
      })
    }
  }

  return {
    simulation,
    board: simulation.board,
    room,
    state,
    bluePlayer,
    redPlayer,
    broadcasts,
    spawn,
    blueUnits,
    redUnits,
    units,
    damage,
    knockOut,
    advance,
    runSimulation
  }
}

export type TestBattle = ReturnType<typeof createTestBattle>

/**
 * A fake GameRoom for code that runs outside of a fight (pick phase:
 * items, cooking, atlas...), around a real GameState. Broadcasts are
 * recorded and the clock (timeouts and intervals) is driven by `advance()`.
 */
export function createTestRoom(state: GameState = createTestGameState()) {
  const broadcasts: RecordedBroadcast[] = []
  const timers: Array<PendingTimer & { every?: number }> = []
  let now = 0

  const schedule = (callback: () => void, delay: number, every?: number) => {
    const timer = { at: now + delay, callback, cleared: false, every }
    timers.push(timer)
    return {
      clear() {
        timer.cleared = true
      }
    }
  }

  const room = {
    state,
    clients: [],
    clock: {
      get currentTime() {
        return now
      },
      setTimeout: (callback: () => void, delay: number) =>
        schedule(callback, delay),
      setInterval: (callback: () => void, delay: number) =>
        schedule(callback, delay, delay)
    },
    broadcast(type: string, data: unknown) {
      broadcasts.push({ type, data })
    },
    checkEvolutionsAfterItemAcquired() {
      return null
    },
    checkEvolutionsAfterPokemonAcquired() {
      return false
    },
    // used by OnUpdatePhaseCommand.stopFightingPhase
    metadata: {},
    setMetadata() {},
    rankPlayers() {}
  } as unknown as GameRoom

  /** Advances the room clock, running the timeouts and intervals due. */
  function advance(ms: number, step = 50) {
    for (let elapsed = 0; elapsed < ms; elapsed += step) {
      now += step
      for (const timer of timers.filter((t) => !t.cleared && t.at <= now)) {
        if (timer.every) timer.at += timer.every
        else timer.cleared = true
        timer.callback()
      }
    }
  }

  return { room, state, broadcasts, advance }
}

/**
 * The player drags an item from their inventory onto one of their units,
 * through the real OnDragDropItemCommand: the item and passive
 * OnItemDroppedEffects run in the same order as in a game.
 */
export function dropItem(
  room: GameRoom,
  player: Player,
  item: Item,
  pokemon: Pokemon
) {
  const command = new OnDragDropItemCommand()
  command.room = room
  command.state = room.state
  command.execute({
    client: { auth: { uid: player.id }, send() {} } as unknown as Client,
    detail: {
      zone: "board-zone",
      index: pokemon.positionY * BOARD_WIDTH + pokemon.positionX,
      id: item
    }
  })
}

/**
 * A player with these units on their board (y = 0 is the bench), in a pick
 * phase room. Items are dropped and units are moved through the real room
 * code, then the synergies are updated as in a game.
 */
export function createTestPickPhase(team: BoardPokemonSetup[]) {
  const { room, state, broadcasts, advance } = createTestRoom()
  const player = createTestPlayer(state, "player")
  const units = team.map((setup) => addToBoard(player, setup))
  player.updateSynergies()

  /** The player drags an item from their inventory onto a unit. */
  const drop = (item: Item, pokemon: Pokemon) =>
    dropItem(room, player, item, pokemon)

  /** The player moves a unit, then the synergies are updated. */
  function move(pokemon: Pokemon, x: number, y: number) {
    const [oldX, oldY] = [pokemon.positionX, pokemon.positionY]
    pokemon.positionX = x
    pokemon.positionY = y
    onPokemonChangePosition({
      pokemon,
      newX: x,
      newY: y,
      oldX,
      oldY,
      player,
      state,
      room
    })
    player.updateSynergies()
  }

  return { room, state, player, units, broadcasts, advance, drop, move }
}

/**
 * Small deterministic PRNG (mulberry32), to replace Math.random in tests:
 * `t.mock.method(Math, "random", seededRandom(42))`
 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let r = Math.imul(a ^ (a >>> 15), 1 | a)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A damage handler that deals nothing, to record the damage a unit would take:
 * `t.mock.method(target, "handleSpecialDamage", noDamage)`
 */
export const noDamage = () => ({ death: false, takenDamage: 0 })

/** The ability animations among the recorded broadcasts. */
export const abilityBroadcasts = (broadcasts: RecordedBroadcast[]) =>
  broadcasts
    .filter((b) => b.type === Transfer.ABILITY)
    .map(
      (b) =>
        b.data as {
          skill: Ability
          positionX: number
          positionY: number
          data?: Record<string, unknown>
        }
    )

/**
 * The stats of a unit, to compare before and after a change that should not
 * touch them (a resurrection, a form kept...): `assert.deepEqual`.
 */
export function statsOf(unit: PokemonEntity) {
  return {
    name: unit.name,
    stars: unit.stars,
    skill: unit.skill,
    maxHP: unit.maxHP,
    atk: unit.atk,
    def: unit.def,
    speDef: unit.speDef,
    speed: unit.speed,
    range: unit.range,
    ap: unit.ap,
    critChance: unit.critChance,
    critPower: unit.critPower
  }
}

/** Throws if a numeric stat became NaN / Infinity / out of bounds. */
export function assertEntitySane(
  entity: PokemonEntity,
  label: string = entity.name
) {
  const numeric: Array<[string, number]> = [
    ["hp", entity.hp],
    ["maxHP", entity.maxHP],
    ["shield", entity.shield],
    ["pp", entity.pp],
    ["atk", entity.atk],
    ["def", entity.def],
    ["speDef", entity.speDef],
    ["ap", entity.ap],
    ["speed", entity.speed],
    ["positionX", entity.positionX],
    ["positionY", entity.positionY]
  ]
  for (const [stat, value] of numeric) {
    if (!Number.isFinite(value)) {
      throw new Error(`${label}: ${stat} is not finite (${value})`)
    }
  }
  if (entity.hp < 0 || entity.hp > entity.maxHP) {
    throw new Error(`${label}: hp ${entity.hp} out of [0, ${entity.maxHP}]`)
  }
  if (entity.shield < 0) {
    throw new Error(`${label}: negative shield ${entity.shield}`)
  }
}

/** Default 2v2 opponents used by the smoke tests. */
export const DEFAULT_RED_TEAM: BoardPokemonSetup[] = [
  { name: Pkm.GEODUDE, x: 3, y: 1 },
  { name: Pkm.ODDISH, x: 5, y: 2 }
]

/**
 * Builds a battle, starts it, runs it for up to `ms` and checks that every
 * remaining unit is sane. Throws (with `label` in the message) otherwise.
 */
export function playFight(
  options: TestBattleOptions,
  label: string,
  ms = 30_000
): TestBattle {
  const battle = createTestBattle(options)
  battle.simulation.start()
  battle.runSimulation(ms)
  battle
    .units()
    .forEach((entity) =>
      assertEntitySane(entity, [label, entity.name].join(" "))
    )
  return battle
}
