import assert from "node:assert/strict"
import { type TestContext, test } from "node:test"
import type { Client } from "colyseus"
import {
  BOARD_WIDTH,
  GOURMET_COOK_DEFAULT_DURATION,
  ITEM_CAROUSEL_BASE_DURATION,
  ItemCarouselStages,
  PORTAL_CAROUSEL_BASE_DURATION,
  PortalCarouselStages
} from "../../config"
import { SPOINK_REROLLS_PER_EMERA } from "../../config/game/atlas"
import { OnStageStartEffect } from "../../core/effects/effect"
import { PassiveEffects } from "../../core/effects/passives"
import type { PokemonEntity } from "../../core/pokemon-entity"
import {
  addToBoard,
  createTestBattle,
  createTestPickPhase,
  createTestPlayer,
  createTestRoom
} from "../../core/test-helpers"
import type Player from "../../models/colyseus-models/player"
import { PlayerChoice } from "../../models/colyseus-models/player-choice"
import type { Pokemon } from "../../models/colyseus-models/pokemon"
import { getPokemonData } from "../../models/precomputed/precomputed-pokemon-data"
import { Emotion, Role } from "../../types"
import { GamePhaseState } from "../../types/enum/Game"
import {
  FossilStones,
  HerbaMysticas,
  Item,
  ItemComponentsNoFossilOrScarf
} from "../../types/enum/Item"
import { Passive } from "../../types/enum/Passive"
import { Pkm } from "../../types/enum/Pokemon"
import { TownEncounters } from "../../types/enum/TownEncounter"
import { WandererBehavior, WandererType } from "../../types/enum/Wanderer"
import { isIn } from "../../utils/array"
import { schemaValues } from "../../utils/schemas"
import GameRoom from "../game-room"
import type GameState from "../states/game-state"
import {
  OnDragDropCombineCommand,
  OnDragDropPokemonCommand,
  OnOverwriteBoardCommand,
  OnPokemonCatchCommand,
  OnSellPokemonCommand,
  OnShopRerollCommand,
  OnUpdateCommand,
  OnUpdatePhaseCommand,
  OnUseItemCommand
} from "./game-commands"

test("no item can be dropped on a board unit once the fight has started (6c50a450a)", () => {
  const { state, player, units, drop } = createTestPickPhase([
    { name: Pkm.GEODUDE, x: 0, y: 1 },
    { name: Pkm.ODDISH, x: 0, y: 0 }
  ])
  const [onBoard, onBench] = units
  player.items.push(Item.CHARCOAL, Item.MAGNET)
  state.phase = GamePhaseState.FIGHT

  drop(Item.CHARCOAL, onBoard)
  drop(Item.MAGNET, onBench)

  assert.equal(onBoard.items.size, 0)
  assert.deepEqual([...player.items], [Item.CHARCOAL])
  assert.ok(onBench.items.has(Item.MAGNET), "the bench is not fighting")
})

/**
 * The Normal synergy gives Silk Scarves and records the items crafted from
 * them; it takes those items back when its tier drops, and gives them back
 * when the tier is reached again. A Silk Scarf from elsewhere (here Fur Coat)
 * is a spare one: it must not change that record (f897b548c).
 */
function setupNormalScarves() {
  const pickPhase = createTestPickPhase([
    // 3 Normal units: tier 1, 1 Silk Scarf
    { name: Pkm.BUNEARY, x: 0, y: 1 },
    { name: Pkm.SLAKOTH, x: 1, y: 1 },
    { name: Pkm.WHISMUR, x: 2, y: 1 },
    { name: Pkm.GEODUDE, x: 4, y: 1 }, // holds the crafted items
    { name: Pkm.FURFROU, x: 0, y: 0 },
    // 2 more Normal units on the bench, for tier 2
    { name: Pkm.LILLIPUP, x: 5, y: 0 },
    { name: Pkm.BIDOOF, x: 6, y: 0 }
  ])
  const { room, player, units, drop } = pickPhase
  const [, , whismur, geodude, furfrou, lillipup, bidoof] = units
  assert.deepEqual([...player.items], [Item.SILK_SCARF])

  /** Fur Coat: Furfrou, on the bench with full stacks, gives a Silk Scarf. */
  function getSpareScarf() {
    furfrou.stacks = furfrou.stacksRequired
    PassiveEffects[Passive.FUR_COAT]
      ?.filter((effect) => effect instanceof OnStageStartEffect)
      .forEach((effect) => effect.apply({ pokemon: furfrou, player, room }))
  }

  /**
   * Crafts a Silk Scarf of the inventory with a component: on the unit
   * holding the component, or in the inventory without a holder.
   */
  function craft(component: Item, holder?: Pokemon) {
    player.items.push(component)
    if (holder) {
      drop(component, holder)
      drop(Item.SILK_SCARF, holder)
      return
    }
    const command = new OnDragDropCombineCommand()
    command.room = room
    command.state = room.state
    command.execute({
      client: { auth: { uid: player.id }, send() {} } as unknown as Client,
      detail: { itemA: Item.SILK_SCARF, itemB: component }
    })
  }

  return {
    ...pickPhase,
    whismur,
    geodude,
    lillipup,
    bidoof,
    getSpareScarf,
    craft
  }
}

/** Every item the player owns: inventory and held items. */
const owned = (player: Player) =>
  [
    ...player.items,
    ...schemaValues(player.board).flatMap((p) => [...p.items.values()])
  ].sort()

test("losing a Normal tier takes back the item crafted from its scarf, not a spare Silk Scarf (f897b548c)", () => {
  const { player, whismur, geodude, getSpareScarf, craft, move } =
    setupNormalScarves()
  getSpareScarf()
  craft(Item.BLACK_GLASSES, geodude)
  assert.ok(geodude.items.has(Item.BLACK_BELT))

  move(whismur, 2, 0) // Normal tier 0

  assert.deepEqual(owned(player), [Item.SILK_SCARF])

  move(whismur, 2, 1) // Normal tier 1 again

  assert.deepEqual(owned(player), [Item.BLACK_BELT, Item.SILK_SCARF])
})

test("reaching a Normal tier again gives back the item taken, never a copy of an item crafted from a spare Silk Scarf (f897b548c)", () => {
  const { player, whismur, geodude, getSpareScarf, craft, move } =
    setupNormalScarves()
  craft(Item.BLACK_GLASSES, geodude)
  move(whismur, 2, 0) // Normal tier 0: the Black Belt is taken back
  assert.deepEqual(owned(player), [])

  getSpareScarf()
  craft(Item.MAGNET) // in the inventory
  assert.deepEqual([...player.items], [Item.MACH_RIBBON])

  move(whismur, 2, 1) // Normal tier 1 again

  assert.deepEqual(owned(player), [Item.BLACK_BELT, Item.MACH_RIBBON])
})

test("gaining a Normal tier gives a new Silk Scarf, not a copy of an item crafted from a spare one (f897b548c)", () => {
  const { player, geodude, lillipup, bidoof, getSpareScarf, craft, move } =
    setupNormalScarves()
  craft(Item.BLACK_GLASSES, geodude) // from the tier 1 scarf
  getSpareScarf()
  craft(Item.MAGNET) // in the inventory
  getSpareScarf()
  craft(Item.CHARCOAL, geodude)

  move(lillipup, 5, 1)
  move(bidoof, 6, 1) // Normal tier 2: one more Silk Scarf

  assert.deepEqual(owned(player), [
    Item.BLACK_BELT,
    Item.EXPLOSIVE_BAND,
    Item.MACH_RIBBON,
    Item.SILK_SCARF
  ])
})

/** The OnUpdatePhaseCommand of a test room, to run its phase steps. */
function phaseCommand(room: GameRoom) {
  const command = new OnUpdatePhaseCommand()
  command.room = room
  command.state = room.state
  return command
}

test("a Pokémon training in the dojo comes back even when its return stage is skipped (52d2ed66e)", () => {
  const { room, state, player, units, drop } = createTestPickPhase([
    { name: Pkm.GEODUDE, x: 3, y: 1 }
  ])
  const [geodude] = units
  const { maxHP } = geodude
  const command = phaseCommand(room)

  state.stageLevel = 15
  player.items.push(Item.BRONZE_DOJO_TICKET)
  drop(Item.BRONZE_DOJO_TICKET, geodude) // 3 stages of training: back at stage 18
  assert.equal(player.board.get(geodude.id)?.name, Pkm.SUBSTITUTE)

  state.stageLevel = 16
  command.updatePlayerBetweenStages(player)
  assert.equal(player.pokemonsTrainingInDojo.length, 1, "still training")

  // Grovyle, met in town at stage 17, skips 2 stages: 17 -> 19
  state.stageLevel = 19
  command.updatePlayerBetweenStages(player)

  assert.equal(player.pokemonsTrainingInDojo.length, 0)
  assert.equal(player.board.get(geodude.id), geodude, "back on the board")
  assert.deepEqual([geodude.positionX, geodude.positionY], [3, 1])
  assert.equal(geodude.maxHP, maxHP + 50, "bronze ticket bonus")
})

test("Dusknoir claims the Emera of the 2 stages after it is met in town (d6aeee986)", () => {
  const { room, state } = createTestRoom()
  // 2 players alive, so that the game goes on after each fight
  const [player] = ["player", "opponent"].map((id) =>
    createTestPlayer(state, id)
  )
  const command = phaseCommand(room)
  state.townEncounter = TownEncounters.DUSKNOIR // met in town at stage 22

  const emeraFromFight = (stage: number) => {
    state.stageLevel = stage
    const emera = player.atlasManager.emera
    command.stopFightingPhase()
    return player.atlasManager.emera - emera
  }

  // stage 24 is a PvE stage: no Emera anyway
  assert.deepEqual([22, 23, 25].map(emeraFromFight), [0, 0, 1])
})

test("a Sudowoodo sent as a Double Up reinforcement stays out of its tree if it already left it (447685a5f)", () => {
  const source = createTestBattle({
    blue: [{ name: Pkm.SUDOWOODO, x: 3, y: 1 }]
  })
  const partner = createTestBattle()
  const [sudowoodo] = source.blueUnits()
  assert.equal(sudowoodo.status.tree, true)
  sudowoodo.status.tree = false // it left its tree during the fight
  source.simulation.winnerId = source.bluePlayer.id
  source.bluePlayer.doubleUpPartnerId = partner.bluePlayer.id
  const command = new OnUpdateCommand()
  command.room = source.room

  command.sendReinforcements(source.simulation, partner.simulation)

  const [reinforcement] = partner.blueUnits()
  assert.equal(reinforcement?.name, Pkm.SUDOWOODO)
  assert.equal(reinforcement.status.tree, false)
})

test("an item choice left open at the end of the pick phase is picked at random, not always the first item (1fbbebd45)", (t) => {
  const offered = [Item.CHARCOAL, Item.MYSTIC_WATER, Item.MAGNET]
  for (const [random, picked] of [
    [0, Item.CHARCOAL],
    [0.99, Item.MAGNET]
  ] as const) {
    const { room, state } = createTestRoom()
    room.pickChoice = GameRoom.prototype.pickChoice
    const player = createTestPlayer(state, "player")
    player.choices.push(new PlayerChoice({ type: "item", items: offered }))
    t.mock.method(Math, "random", () => random)

    phaseCommand(room).stopPickingPhase()

    t.mock.restoreAll()
    assert.deepEqual([...player.items], [picked], `random ${random}`)
  }
})

/** The copies of a unit that players can still buy: in the pool and in the shops. */
function copiesLeft(state: GameState, pkm: Pkm) {
  const pool = state.shop.getPool(getPokemonData(pkm).rarity) ?? []
  const shops = schemaValues(state.players).flatMap((p) => [...p.shop])
  return [...pool, ...shops].filter((name) => name === pkm).length
}

/** A Meltan casts Magnet Pull: a Steel unit leaves the pool and waits to be caught. */
async function magnetPull(t: TestContext, state: GameState, player: Player) {
  t.mock.method(Math, "random", () => 0) // a common Steel unit: Aron
  const meltan = { ap: 0, luck: 0 } as PokemonEntity
  const pulled = state.shop.magnetPull(meltan, player, state)
  t.mock.restoreAll()
  assert.equal(pulled, Pkm.ARON)
  const wanderer = player.spawnWanderingPokemon({
    pkm: pulled,
    type: WandererType.CATCHABLE,
    behavior: WandererBehavior.SPECTATE
  })
  await new Promise((resolve) => setTimeout(resolve)) // it appears on the next tick
  assert.ok(player.wanderers.has(wanderer.id))
  return wanderer
}

test("a unit pulled by Magnet Pull and not caught goes back to the pool at the end of the fight (25b9c3f50)", async (t) => {
  const { room, state } = createTestRoom()
  // 2 players alive, so that the game goes on after the fight
  const [player] = ["player", "opponent"].map((id) =>
    createTestPlayer(state, id)
  )
  const copies = copiesLeft(state, Pkm.ARON)
  await magnetPull(t, state, player)
  assert.equal(copiesLeft(state, Pkm.ARON), copies - 1)

  state.stageLevel = 5
  phaseCommand(room).stopFightingPhase()

  assert.equal(player.wanderers.size, 0)
  assert.equal(copiesLeft(state, Pkm.ARON), copies)
})

test("a unit pulled by Magnet Pull and caught with a full bench goes back to the pool (25b9c3f50)", async (t) => {
  for (const fullBench of [false, true]) {
    const { room, state } = createTestRoom()
    const player = createTestPlayer(state, "player")
    const benchSize = fullBench ? BOARD_WIDTH : BOARD_WIDTH - 1
    for (let x = 0; x < benchSize; x++) {
      addToBoard(player, { name: Pkm.SNORLAX, x, y: 0 })
    }
    const copies = copiesLeft(state, Pkm.ARON)
    const wanderer = await magnetPull(t, state, player)
    const command = new OnPokemonCatchCommand()
    command.room = room
    command.state = state

    await command.execute({
      client: { auth: { uid: player.id } } as unknown as Client,
      playerId: player.id,
      id: wanderer.id
    })

    const caught = schemaValues(player.board).some((p) => p.name === Pkm.ARON)
    assert.equal(caught, !fullBench, `full bench: ${fullBench}`)
    assert.equal(
      copiesLeft(state, Pkm.ARON),
      fullBench ? copies : copies - 1,
      `full bench: ${fullBench}`
    )
  }
})

test("swapping a Mantyke next to a Remoraid with a Remoraid on the bench moves both before any evolution (70c1fb2c2)", () => {
  const { room, state, player, units } = createTestPickPhase([
    { name: Pkm.MANTYKE, x: 3, y: 1, items: [Item.PROTECTOR] },
    { name: Pkm.REMORAID, x: 4, y: 1 },
    { name: Pkm.REMORAID, x: 0, y: 0 } // bench
  ])
  state.phase = GamePhaseState.PICK
  // the room steps that follow a successful drag
  room.getTeamSize = GameRoom.prototype.getTeamSize
  room.givePendingPokemons = () => {} // no unit waits for a bench spot
  const [mantyke] = units
  const command = new OnDragDropPokemonCommand()
  command.room = room
  command.state = state

  // the Mantyke is dragged onto the benched Remoraid
  command.execute({
    client: { auth: { uid: player.id }, send() {} } as unknown as Client,
    detail: { id: mantyke.id, x: 0, y: 0 }
  })

  const board = schemaValues(player.board)
  assert.deepEqual(
    board.map((p) => [p.name, p.positionX, p.positionY]),
    [
      [Pkm.MANTYKE, 0, 0], // on the bench: no evolution
      [Pkm.REMORAID, 4, 1],
      [Pkm.REMORAID, 3, 1]
    ]
  )
  const items = [...player.items, ...board.flatMap((p) => [...p.items])]
  assert.deepEqual(
    items.filter((item) => item === Item.PROTECTOR),
    [Item.PROTECTOR],
    "the tool held by the Mantyke is not copied"
  )
})

test("selling a Human straight from the board gives back its TM, as from the bench (cd4f07b10)", () => {
  for (const from of ["bench", "board"]) {
    // 3 Humans, then 2 after the sale: the Human tier and its TM stay
    const { room, state, player, units, drop, move } = createTestPickPhase([
      { name: Pkm.ABRA, x: 0, y: 1 },
      { name: Pkm.MACHOP, x: 1, y: 1 },
      { name: Pkm.MAGBY, x: 2, y: 1 }
    ])
    state.phase = GamePhaseState.PICK
    // the room steps that follow a sale
    room.getTeamSize = GameRoom.prototype.getTeamSize
    room.givePendingPokemons = () => {} // no unit waits for a bench spot
    const [abra] = units
    const [tm] = player.tms // given by the first Human tier
    drop(tm, abra)
    if (from === "bench") move(abra, 0, 0)

    const command = new OnSellPokemonCommand()
    command.room = room
    command.state = state
    command.execute({
      client: { auth: { uid: player.id }, send() {} } as unknown as Client,
      pokemonId: abra.id
    })

    assert.equal(player.board.has(abra.id), false)
    assert.deepEqual(
      player.items.filter((item) => item === tm),
      [tm],
      `sold from the ${from}`
    )
  }
})

for (const [chefName, dishes] of [
  [Pkm.TROPIUS, [Item.NANAB_BERRY]], // given to the inventory
  [Pkm.CHERRIM, HerbaMysticas] // fed to its neighbours
] as const) {
  test(`selling ${chefName} takes back the ${dishes[0]} it cooked, selling another unit does not (4594ff58f)`, () => {
    for (const chefSold of [false, true]) {
      // 4 Gourmets, or 3 after the sale: the Chef Hat stays
      const { room, state, player, units, drop, advance } = createTestPickPhase(
        [
          { name: chefName, x: 0, y: 1 },
          { name: Pkm.MUNCHLAX, x: 1, y: 1 },
          { name: Pkm.LICKITUNG, x: 2, y: 1 },
          { name: Pkm.APPLIN, x: 3, y: 1 },
          { name: Pkm.MAGIKARP, x: 7, y: 3 } // too far to be fed
        ]
      )
      const [chef, , , , magikarp] = units
      state.phase = GamePhaseState.PICK
      // the room steps that follow a sale
      room.getTeamSize = GameRoom.prototype.getTeamSize
      room.givePendingPokemons = () => {} // no unit waits for a bench spot
      const nbDishes = () =>
        [
          ...player.items,
          ...schemaValues(player.board).flatMap((p) => [...p.dishes.values()])
        ].filter((item) => isIn(dishes, item)).length
      drop(Item.CHEF_HAT, chef)
      advance(GOURMET_COOK_DEFAULT_DURATION + 500)
      const cooked = nbDishes()
      assert.ok(cooked > 0, `${chefName} cooked`)

      const command = new OnSellPokemonCommand()
      command.room = room
      command.state = state
      command.execute({
        client: { auth: { uid: player.id }, send() {} } as unknown as Client,
        pokemonId: (chefSold ? chef : magikarp).id
      })

      assert.equal(nbDishes(), chefSold ? 0 : cooked)
    }
  })
}

test("a unit that changes form when it leaves the board gives its removable item back once (7fa5fa3b6)", () => {
  const { player, units, move } = createTestPickPhase([
    { name: Pkm.CHERRIM, x: 0, y: 1, items: [Item.PROTECTOR] },
    { name: Pkm.CHINCHOU, x: 1, y: 1 }, // Light tier 1, with Cherrim
    { name: Pkm.CLEFAIRY, x: 2, y: 1 }
  ])
  const onBoard = (name: Pkm) =>
    schemaValues(player.board).find((p) => p.name === name)
  player.lightX = 3
  player.lightY = 2
  move(units[0], 3, 2)
  const cherrimSunlight = onBoard(Pkm.CHERRIM_SUNLIGHT)!
  assert.ok(cherrimSunlight.items.has(Item.PROTECTOR))

  move(cherrimSunlight, 0, 0)

  assert.equal(onBoard(Pkm.CHERRIM)?.items.size, 0)
  assert.deepEqual([...player.items], [Item.PROTECTOR])
})

test("Mantyke evolves next to a Remoraid, whichever of the two is moved (3e99bafb3)", () => {
  for (const moved of [Pkm.MANTYKE, Pkm.REMORAID]) {
    const { player, units, move } = createTestPickPhase([
      { name: Pkm.MANTYKE, x: 1, y: 1 },
      { name: Pkm.REMORAID, x: 5, y: 1 }
    ])
    const names = () => schemaValues(player.board).map((p) => p.name)
    const unit = units.find((p) => p.name === moved)!

    move(unit, 3, 1)
    assert.ok(names().includes(Pkm.MANTYKE), `${moved} still too far`)
    move(unit, moved === Pkm.MANTYKE ? 4 : 2, 1)
    assert.ok(names().includes(Pkm.MANTINE), `${moved} moved`)
  }
})

test("a Poipole that got its last stack without evolving evolves at the start of the stage (2c5c59c94)", () => {
  for (const [missingStacks, name] of [
    [1, Pkm.POIPOLE],
    [0, Pkm.NAGANADEL]
  ] as const) {
    const { room, player, units } = createTestPickPhase([
      { name: Pkm.POIPOLE, x: 3, y: 1 }
    ])
    units[0].stacks = units[0].stacksRequired - missingStacks

    phaseCommand(room).updatePlayerBetweenStages(player)

    assert.deepEqual(
      schemaValues(player.board).map((p) => p.name),
      [name]
    )
  }
})

test("Tandemaus grows at the stages 15 and 20 (54cf6c06e)", () => {
  const { room, state, player } = createTestPickPhase([
    { name: Pkm.TANDEMAUS, x: 3, y: 1 }
  ])
  const nameAtStage = (stage: number) => {
    state.stageLevel = stage
    phaseCommand(room).updatePlayerBetweenStages(player)
    return schemaValues(player.board)[0].name
  }

  assert.deepEqual([14, 15, 19, 20].map(nameAtStage), [
    Pkm.TANDEMAUS,
    Pkm.MAUSHOLD_THREE,
    Pkm.MAUSHOLD_THREE,
    Pkm.MAUSHOLD_FOUR
  ])
})

test("the Hidden Powers of a stage do not wait for the next shop when the shop is locked (ac135aa74)", () => {
  for (const shopLocked of [false, true]) {
    const { room, state } = createTestRoom()
    // 2 players alive, so that the game goes on after the fight
    const [player] = ["player", "opponent"].map((id) =>
      createTestPlayer(state, id)
    )
    player.shopLocked = shopLocked
    player.unownReminiscences = 2

    phaseCommand(room).stopFightingPhase()

    assert.equal(player.unownReminiscences, 0, `shop locked: ${shopLocked}`)
  }
})

test("a starter, unique or legendary choice left open at the end of the pick phase is picked (7eff3421b)", () => {
  for (const [type, pokemons] of [
    ["starter", [Pkm.BULBASAUR, Pkm.CHARMANDER]],
    ["unique", [Pkm.LAPRAS, Pkm.HERACROSS]],
    ["legendary", [Pkm.MEWTWO, Pkm.LUGIA]]
  ] as const) {
    const { room, state } = createTestRoom()
    room.pickChoice = GameRoom.prototype.pickChoice
    room.givePokemons = GameRoom.prototype.givePokemons
    room.givePendingPokemons = () => {} // no unit waits for a bench spot
    const player = createTestPlayer(state, "player")
    player.choices.push(new PlayerChoice({ type, pokemons: [...pokemons] }))

    phaseCommand(room).stopPickingPhase()

    assert.equal(player.choices.length, 0, type)
    const board = schemaValues(player.board).map((p) => p.name)
    assert.equal(board.length, 1, type)
    assert.ok(isIn(pokemons, board[0]), `${type}: ${board[0]}`)
  }
})

test("a gift can only be opened by a player who owns it, and once (62e8ee838)", () => {
  const { room, state } = createTestRoom()
  const [player, partner] = ["player", "partner"].map((id) =>
    createTestPlayer(state, id)
  )
  player.doubleUpPartnerId = partner.id
  const command = new OnUseItemCommand()
  command.room = room
  command.state = state
  const openGift = () => {
    const { level, experience } = player.experienceManager
    command.execute({
      client: { auth: { uid: player.id }, send() {} } as unknown as Client,
      item: Item.SMALL_EXP_GIFT
    })
    const { experienceManager } = player
    return (
      experienceManager.level !== level ||
      experienceManager.experience !== experience
    )
  }

  assert.equal(openGift(), false, "not owned")
  player.items.push(Item.SMALL_EXP_GIFT)
  assert.equal(openGift(), true, "owned")
  assert.equal(openGift(), false, "already opened")
})

test("only an admin can overwrite their board, or anyone in dev mode", (t) => {
  const mode = process.env.MODE
  t.after(() => {
    if (mode === undefined) delete process.env.MODE
    else process.env.MODE = mode
  })

  const overwrite = (mode: string, role: Role) => {
    const { room, state } = createTestRoom()
    room.getTeamSize = GameRoom.prototype.getTeamSize
    const player = createTestPlayer(state, "player")
    player.role = role
    addToBoard(player, { name: Pkm.GEODUDE, x: 0, y: 1 })
    const command = new OnOverwriteBoardCommand()
    command.room = room
    command.state = state
    process.env.MODE = mode
    command.execute({
      playerId: player.id,
      board: [
        {
          name: Pkm.TERRAKION,
          emotion: Emotion.NORMAL,
          shiny: false,
          items: [Item.CHOICE_SPECS],
          x: 3,
          y: 2
        }
      ]
    })
    return schemaValues(player.board)
  }

  for (const [mode, role] of [
    ["dev", Role.BASIC],
    ["production", Role.ADMIN]
  ] as const) {
    const board = overwrite(mode, role)
    assert.equal(board.length, 1, `${role} in ${mode}`)
    const [unit] = board
    assert.equal(unit.name, Pkm.TERRAKION)
    assert.deepEqual([unit.positionX, unit.positionY], [3, 2])
    assert.deepEqual([...unit.items.values()], [Item.CHOICE_SPECS])
  }

  for (const role of [Role.BASIC, Role.MODERATOR]) {
    const names = overwrite("production", role).map((p) => p.name)
    assert.deepEqual(names, [Pkm.GEODUDE], `${role} in production`)
  }
})

test("Spoink gives an Emera every 80 rerolls, as its description says (fc430154c)", () => {
  assert.equal(SPOINK_REROLLS_PER_EMERA, 80)
  for (const spoink of [false, true]) {
    const { room, state } = createTestRoom()
    const player = createTestPlayer(state, "player")
    if (spoink) player.atlasManager.unlockedNodes.add("spoink")
    player.money = 10
    const command = new OnShopRerollCommand()
    command.room = room
    command.state = state
    /** The Emeras given by this reroll of the game. */
    const emeraOfReroll = (reroll: number) => {
      const { emera } = player.atlasManager
      player.gameStats.rerollCount = reroll - 1
      command.execute(player.id)
      assert.equal(player.gameStats.rerollCount, reroll)
      return player.atlasManager.emera - emera
    }

    assert.deepEqual(
      [79, 80, 100, 160].map(emeraOfReroll),
      spoink ? [0, 1, 0, 1] : [0, 0, 0, 0]
    )
  }
})

test("a town encounter makes the item carousels last 5 seconds more, but not the portals (b6d1ff903)", () => {
  const townDuration = (stageLevel: number, townEncounter: string | null) => {
    const { room, state } = createTestRoom()
    createTestPlayer(state, "player")
    state.stageLevel = stageLevel
    room.miniGame = {
      initialize() {
        state.townEncounter = townEncounter as typeof state.townEncounter
      }
    } as unknown as GameRoom["miniGame"]
    phaseCommand(room).initializeTownPhase()
    return state.time
  }

  const [firstCarousel] = ItemCarouselStages
  assert.equal(townDuration(firstCarousel, null), ITEM_CAROUSEL_BASE_DURATION)
  assert.equal(
    townDuration(firstCarousel, TownEncounters.KECLEON),
    ITEM_CAROUSEL_BASE_DURATION + 5000
  )
  for (const stage of PortalCarouselStages) {
    for (const encounter of [null, TownEncounters.KECLEON]) {
      assert.equal(
        townDuration(stage, encounter),
        PORTAL_CAROUSEL_BASE_DURATION,
        `stage ${stage}, ${encounter}`
      )
    }
  }
})

test("an Exchange Ticket exchanges any Fossil Stone, the generic one included, for an item component (9b090e1b5)", () => {
  const exchange = (item: Item) => {
    const { room, state } = createTestRoom()
    const player = createTestPlayer(state, "player")
    player.items.push(Item.EXCHANGE_TICKET, item)
    const command = new OnDragDropCombineCommand()
    command.room = room
    command.state = state
    command.execute({
      client: { auth: { uid: player.id }, send() {} } as unknown as Client,
      detail: { itemA: Item.EXCHANGE_TICKET, itemB: item }
    })
    return [...player.items]
  }

  for (const stone of [Item.FOSSIL_STONE, ...FossilStones]) {
    const items = exchange(stone)
    assert.equal(items.length, 1, `${stone}: ${items}`)
    assert.ok(isIn(ItemComponentsNoFossilOrScarf, items[0]), items[0])
  }
  // an item that is not exchangeable stays, with the ticket
  assert.deepEqual(exchange(Item.CHEF_HAT), [
    Item.EXCHANGE_TICKET,
    Item.CHEF_HAT
  ])
})
