import type { MapSchema } from "@colyseus/schema"
import {
  Bodies,
  Body,
  Composite,
  Constraint,
  Engine,
  Events,
  Vector
} from "matter-js"
import {
  ItemCarouselStages,
  PortalCarouselStages,
  RegionDetails,
  TownEncounterSellPrice,
  TownEncountersByStage
} from "../config"
import { FloatingItem } from "../models/colyseus-models/floating-item"
import type Player from "../models/colyseus-models/player"
import { PlayerChoice } from "../models/colyseus-models/player-choice"
import { PokemonAvatarModel } from "../models/colyseus-models/pokemon-avatar"
import { Portal, SynergySymbol } from "../models/colyseus-models/portal"
import type GameRoom from "../rooms/game-room"
import type GameState from "../rooms/states/game-state"
import { FossilStones, SynergyGivenByItem, Transfer } from "../types"
import { DungeonPMDO } from "../types/enum/Dungeon"
import { PokemonActionState } from "../types/enum/Game"
import {
  CraftableItemsNoScarves,
  CraftableNoStonesOrScarves,
  Item,
  ItemComponentsNoFossilOrScarf,
  MissionOrders,
  NonSpecialBerries,
  SynergyGems,
  SynergyGivenByGem,
  SynergyItemsNoSpecial,
  SynergyStones,
  Tools
} from "../types/enum/Item"
import { SpecialGameRule } from "../types/enum/SpecialGameRule"
import { Synergy, SynergyArray } from "../types/enum/Synergy"
import { type TownEncounter, TownEncounters } from "../types/enum/TownEncounter"
import type { NpcDialog } from "../types/strings/NpcDialog"
import { isIn } from "../utils/array"
import { clamp, max } from "../utils/number"
import { getOrientation } from "../utils/orientation"
import {
  chance,
  pickNRandomIn,
  pickRandomIn,
  randomBetween,
  randomWeighted,
  shuffleArray
} from "../utils/random"
import { schemaKeys, schemaValues } from "../utils/schemas"
import { giveRandomEgg } from "./eggs"
import { assignStarters, assignUniquePropositions } from "./pools"
import { spawnDIAYAvatar } from "./scribbles"
import { getSynergyTier } from "./synergies"

const PLAYER_VELOCITY = 2
const ITEM_ROTATION_SPEED = 0.0004
const PORTAL_ROTATION_SPEED = 0.0003
const SYMBOL_ROTATION_SPEED = 0.0006
const CAROUSEL_RADIUS_X = 150
const CAROUSEL_RADIUS_Y = 125
const AVATAR_RADIUS = 25
const NB_SYMBOLS_PER_PLAYER = 4

export class MiniGame {
  avatars: MapSchema<PokemonAvatarModel> | undefined
  items: MapSchema<FloatingItem> | undefined
  portals: MapSchema<Portal> | undefined
  symbols: MapSchema<SynergySymbol> | undefined
  symbolsByPortal: Map<string, SynergySymbol[]> = new Map()
  bodies: Map<string, Body>
  alivePlayers: Player[]
  engine: Engine
  centerX: number = 335
  centerY: number = 235
  timeElapsed: number = 0
  rotationDirection: number = 1

  constructor(room: GameRoom) {
    this.engine = Engine.create({ gravity: { x: 0, y: 0 } })
    this.bodies = new Map<string, Body>()
    this.alivePlayers = []
    Composite.add(
      this.engine.world,
      // bottom wall
      Bodies.rectangle(-50, -70, 2000, 40, {
        isStatic: true,
        restitution: 1
      })
    )
    Composite.add(
      this.engine.world,
      // left wall
      Bodies.rectangle(-70, 0, 40, 2000, {
        isStatic: true,
        restitution: 1
      })
    )
    Composite.add(
      this.engine.world,
      // right wall
      Bodies.rectangle(740, 0, 40, 2000, {
        isStatic: true,
        restitution: 1
      })
    )
    Composite.add(
      this.engine.world,
      // up wall
      Bodies.rectangle(-50, 540, 2000, 40, {
        isStatic: true,
        restitution: 1
      })
    )
    Events.on(this.engine, "beforeUpdate", () => {
      this.items?.forEach((item) => {
        if (item.avatarId === "") {
          const itemBody = this.bodies.get(item.id)
          if (itemBody) {
            const t = this.timeElapsed * ITEM_ROTATION_SPEED
            const x =
              this.centerX +
              Math.cos(t + (Math.PI * 2 * item.index) / this.items!.size) *
                CAROUSEL_RADIUS_X
            const y =
              this.centerY +
              Math.sin(t + (Math.PI * 2 * item.index) / this.items!.size) *
                CAROUSEL_RADIUS_Y
            Body.setPosition(itemBody, { x, y })
          }
        }
      })

      this.portals?.forEach((portal) => {
        if (portal.avatarId === "") {
          const portalBody = this.bodies.get(portal.id)
          if (portalBody) {
            const t = this.timeElapsed * PORTAL_ROTATION_SPEED
            const x =
              this.centerX +
              Math.cos(t + (Math.PI * 2 * portal.index) / this.portals!.size) *
                CAROUSEL_RADIUS_X
            const y =
              this.centerY +
              Math.sin(t + (Math.PI * 2 * portal.index) / this.portals!.size) *
                CAROUSEL_RADIUS_Y
            Body.setPosition(portalBody, { x, y })
          }
        }
      })
    })

    Events.on(this.engine, "collisionStart", (event) => {
      event.pairs.forEach(({ bodyA, bodyB }) => {
        if (
          (this.items?.has(bodyA.label) && this.avatars?.has(bodyB.label)) ||
          (this.avatars?.has(bodyA.label) && this.items?.has(bodyB.label))
        ) {
          // when avatar collides with an item
          const avatarBody = this.avatars?.has(bodyA.label) ? bodyA : bodyB
          const itemBody = this.items?.has(bodyA.label) ? bodyA : bodyB
          const avatar = this.avatars.get(avatarBody.label)
          const item = this.items.get(itemBody.label)
          const encounter = room.state.townEncounter

          if (avatar?.itemId === "" && item?.avatarId === "") {
            if (encounter && encounter in TownEncounterSellPrice) {
              const player = room.state.players.get(avatar.id)
              const client = room.clients.find(
                (cli) => cli.auth.uid === avatar.id
              )
              const price =
                room.state.specialGameRule === SpecialGameRule.TOWN_FESTIVAL
                  ? 0
                  : TownEncounterSellPrice[encounter]!
              if ((player?.money ?? 0) < price) {
                // too poor to buy one item from kecleon's shop
                client?.send(Transfer.NPC_DIALOG, {
                  npc: encounter,
                  dialog: "tell_price" satisfies NpcDialog,
                  price: price
                })
                return
              } else {
                client?.send(Transfer.NPC_DIALOG, {
                  npc: encounter,
                  dialog: "thank_you" satisfies NpcDialog
                })
                if (player) {
                  player.money -= price
                }
              }
            }

            const constraint = Constraint.create({
              bodyA: avatarBody,
              bodyB: itemBody
            })
            Composite.add(this.engine.world, constraint)
            avatar.itemId = item.id
            item.avatarId = avatar.id

            itemBody.collisionFilter.mask = 0 // item no longer collide
            avatarBody.collisionFilter.mask = 0 // player no longer collide after taking an item

            const player = this.alivePlayers.find((p) => p.id === avatar!.id)
            if (player && player.isBot) {
              // make bots return to outer circle
              const i = this.alivePlayers.indexOf(player)
              avatar.targetX =
                this.centerX +
                Math.cos((2 * Math.PI * i) / this.alivePlayers.length) * 300
              avatar.targetY =
                this.centerY +
                Math.sin((2 * Math.PI * i) / this.alivePlayers.length) * 250
            }
          }
        }

        if (
          (this.portals?.has(bodyA.label) && this.avatars?.has(bodyB.label)) ||
          (this.avatars?.has(bodyA.label) && this.portals?.has(bodyB.label))
        ) {
          // when avatar collides with a portal
          const avatarBody = this.avatars?.has(bodyA.label) ? bodyA : bodyB
          const portalBody = this.portals?.has(bodyA.label) ? bodyA : bodyB
          const avatar = this.avatars.get(avatarBody.label)
          const portal = this.portals.get(portalBody.label)

          if (avatar?.portalId === "" && portal?.avatarId === "") {
            //logger.debug(`${avatar.name} is taking portal ${portal.id}`)
            portal.avatarId = avatar.id
            avatar.portalId = portal.id
            Composite.remove(this.engine.world, avatarBody)
            Composite.remove(this.engine.world, portalBody)
            this.bodies.delete(avatar.id)
            this.bodies.delete(portal.id)
          }
        }
      })
    })
  }

  create(
    avatars: MapSchema<PokemonAvatarModel>,
    items: MapSchema<FloatingItem>,
    portals: MapSchema<Portal>,
    symbols: MapSchema<SynergySymbol>
  ) {
    this.avatars = avatars
    this.items = items
    this.portals = portals
    this.symbols = symbols
  }

  initialize(state: GameState, room: GameRoom) {
    const { players, stageLevel } = state
    this.timeElapsed = 0
    this.rotationDirection = 1

    if (stageLevel in TownEncountersByStage) {
      let encounter = randomWeighted(
        TownEncountersByStage[stageLevel],
        state.specialGameRule === SpecialGameRule.TOWN_FESTIVAL ? undefined : 1
      ) as TownEncounter | null
      if (stageLevel === 0 && state.specialGameRule != null) {
        encounter = null // disable stage 0 encounters in scribble to not overlap with special rules
      }
      if (
        encounter != null &&
        state.townEncounters.has(encounter) &&
        state.specialGameRule !== SpecialGameRule.TOWN_FESTIVAL
      ) {
        encounter = null // prevent getting the same encounter twice in a game
      }
      state.townEncounter = encounter ?? null
      if (encounter) {
        state.townEncounters.add(encounter)
        // add a fixed blocked circle collision body around encounter
        const body = Bodies.circle(this.centerX, this.centerY, 20, {
          isStatic: true,
          collisionFilter: {
            mask: 1
          }
        })
        Composite.add(this.engine.world, body)
        this.bodies.set("encounter", body)
      }
    } else {
      state.townEncounter = null
    }

    this.alivePlayers = [] as Player[]
    players.forEach((p) => {
      if (p.alive) {
        this.alivePlayers.push(p)
      }
    })
    this.alivePlayers.forEach((player, i) => {
      const x =
        this.centerX +
        Math.cos((2 * Math.PI * i) / this.alivePlayers.length) * 300
      const y =
        this.centerY +
        Math.sin((2 * Math.PI * i) / this.alivePlayers.length) * 250
      let retentionDelay =
        (state.townEncounter ? 10000 : 5000) +
        (this.alivePlayers.length - player.rank) * 2000

      if (stageLevel === 0) {
        retentionDelay = 12000
      } else if (PortalCarouselStages.includes(stageLevel)) {
        retentionDelay = 8000
      } else if (stageLevel < 5) {
        retentionDelay = state.townEncounter ? 10000 : 5000
      }

      if (player.isBot) {
        retentionDelay += randomBetween(1000, 6000)
      }

      const avatar = new PokemonAvatarModel(
        player.id,
        player.avatar,
        x,
        y,
        retentionDelay
      )

      if (player.isBot) {
        avatar.targetX =
          this.centerX +
          Math.cos((2 * Math.PI * i) / this.alivePlayers.length) *
            CAROUSEL_RADIUS_X
        avatar.targetY =
          this.centerY +
          Math.sin((2 * Math.PI * i) / this.alivePlayers.length) *
            CAROUSEL_RADIUS_Y
      }

      this.avatars!.set(avatar.id, avatar)
      const body = Bodies.circle(x, y, AVATAR_RADIUS)
      body.label = avatar.id
      body.isStatic = true // makes players immovable until release time
      this.bodies.set(avatar.id, body)
      Composite.add(this.engine.world, body)
    })

    if (PortalCarouselStages.includes(stageLevel)) {
      this.initializePortalCarousel(stageLevel, room)
      room.broadcast(
        Transfer.PRELOAD_MAPS,
        schemaValues(this.portals!).map((p) => p.map)
      )
    } else if (ItemCarouselStages.includes(stageLevel)) {
      this.initializeItemsCarousel(state)
    }

    if (state.townEncounter === TownEncounters.SPINDA) {
      this.rotationDirection = chance(1 / 2) ? 1.5 : -1.5
      for (let i = 0; i < randomBetween(1, 3); i++) {
        room.clock.setTimeout(
          () => {
            room.broadcast(Transfer.NPC_DIALOG, {
              npc: TownEncounters.SPINDA
            })
            this.rotationDirection *= -1
          },
          randomBetween(5000, 14000)
        )
      }
    } else if (state.townEncounter === TownEncounters.REGIROCK) {
      this.alivePlayers.forEach((player) => {
        player.life += 15
      })
    } else if (state.townEncounter === TownEncounters.WOBBUFFET) {
      this.alivePlayers.forEach((player) => {
        player.items.push(Item.RECYCLE_TICKET)
      })
    } else if (state.townEncounter === TownEncounters.CROAGUNK) {
      this.alivePlayers.forEach((player) => {
        player.items.push(Item.EXCHANGE_TICKET)
      })
    } else if (state.townEncounter === TownEncounters.MUNCHLAX) {
      this.alivePlayers.forEach((player) => {
        player.items.push(Item.PICNIC_SET)
      })
    } else if (state.townEncounter === TownEncounters.XATU) {
      this.alivePlayers.forEach((player) => {
        player.items.push(Item.TREASURE_BOX)
      })
    } else if (state.townEncounter === TownEncounters.MAKUHITA) {
      const ticket =
        state.stageLevel >= 15
          ? Item.GOLD_DOJO_TICKET
          : state.stageLevel >= 10
            ? Item.SILVER_DOJO_TICKET
            : Item.BRONZE_DOJO_TICKET
      this.alivePlayers.forEach((player) => {
        player.items.push(ticket)
      })
    } else if (state.townEncounter === TownEncounters.MAGNEZONE) {
      state.outlawStage = randomBetween(5, 15)
      this.alivePlayers.forEach((player) => {
        player.items.push(Item.WANTED_NOTICE)
      })
    } else if (state.townEncounter === TownEncounters.KINGAMBIT) {
      const highestLifePlayer = this.alivePlayers.reduce((prev, current) =>
        prev.life > current.life ? prev : current
      )
      highestLifePlayer.items.push(Item.LEADERS_CREST)
    } else if (state.townEncounter === TownEncounters.LAPRAS) {
      this.alivePlayers.forEach((player) => {
        player.items.push(Item.LAPRAS_PASSPORT)
      })
    } else if (state.townEncounter === TownEncounters.CHIMECHO) {
      this.alivePlayers.forEach((player) => {
        player.items.push(Item.SOOTHE_BELL)
      })
    } else if (state.townEncounter === TownEncounters.SPOINK) {
      this.alivePlayers.forEach((player) => {
        player.shopFreeRolls += player.rank
      })
    }
  }

  initializeItemsCarousel(state: GameState) {
    const items = this.pickRandomItems(state)

    for (let j = 0; j < items.length; j++) {
      const x = this.centerX + Math.cos((Math.PI * 2 * j) / items.length) * 100
      const y = this.centerY + Math.sin((Math.PI * 2 * j) / items.length) * 90
      const name = items[j]
      const floatingItem = new FloatingItem(name, x, y, j)
      this.items?.set(floatingItem.id, floatingItem)
      const body = Bodies.circle(x, y, 20)
      body.label = floatingItem.id
      body.isSensor = true
      this.bodies.set(floatingItem.id, body)
      Composite.add(this.engine.world, body)
    }
  }

  initializePortalCarousel(stageLevel: number, room: GameRoom) {
    const nbPortals = clamp(this.alivePlayers.length + 1, 3, 9)
    for (let i = 0; i < nbPortals; i++) {
      const x = this.centerX + Math.cos((Math.PI * 2 * i) / nbPortals) * 115
      const y = this.centerY + Math.sin((Math.PI * 2 * i) / nbPortals) * 115
      const portal = new Portal(x, y, i)
      this.portals?.set(portal.id, portal)
      const body = Bodies.circle(x, y, 30)
      body.label = portal.id
      body.isSensor = true
      this.bodies.set(portal.id, body)
      Composite.add(this.engine.world, body)
    }

    this.pickRandomSynergySymbols(stageLevel, room)
  }

  update(dt: number) {
    this.timeElapsed += dt * this.rotationDirection
    Engine.update(this.engine, dt)
    this.avatars?.forEach((a) => {
      if (a.timer > 0) {
        a.timer = a.timer - dt
      }
    })
    this.bodies.forEach((body, id) => {
      if (
        body.position.x < 0 ||
        body.position.x > 720 ||
        body.position.y < 0 ||
        body.position.y > 590
      ) {
        // prevent going out of bounds in case of lag
        Body.setPosition(body, {
          x: clamp(body.position.x, -50 + AVATAR_RADIUS, 740 - AVATAR_RADIUS),
          y: clamp(body.position.y, -70 + AVATAR_RADIUS, 540 - AVATAR_RADIUS)
        })
      }
      if (this.avatars?.has(id)) {
        const avatar = this.avatars.get(id)!
        avatar.x = body.position.x
        avatar.y = body.position.y
        this.updatePlayerVector(id)
      } else if (this.items?.has(id)) {
        const item = this.items.get(id)!
        item.x = body.position.x
        item.y = body.position.y
      } else if (this.portals?.has(id)) {
        const portal = this.portals.get(id)!
        portal.x = body.position.x
        portal.y = body.position.y
        const symbols = this.symbolsByPortal.get(portal.id) ?? []
        symbols.forEach((symbol) => {
          symbol.x =
            portal.x +
            Math.cos(
              this.timeElapsed * SYMBOL_ROTATION_SPEED +
                (Math.PI * 2 * symbol.index) / symbols.length
            ) *
              25
          symbol.y =
            portal.y +
            Math.sin(
              this.timeElapsed * SYMBOL_ROTATION_SPEED +
                (Math.PI * 2 * symbol.index) / symbols.length
            ) *
              25
        })
      }
    })
  }

  pickRandomItems(state: GameState): Item[] {
    const stageLevel = state.stageLevel
    const encounter = state.townEncounter
    const items: Item[] = []

    let nbItemsToPick = clamp(this.alivePlayers.length + 3, 5, 9)
    let maxCopiesPerItem = 2
    let itemsSet: readonly Item[] = ItemComponentsNoFossilOrScarf

    if (stageLevel >= 20) {
      // Carousels after stage 20 propose full items and no longer components, and have one more proposition
      nbItemsToPick += 1
      maxCopiesPerItem = 1
      itemsSet = CraftableItemsNoScarves
    }

    if (encounter === TownEncounters.KECLEON) {
      const topSynergies = schemaValues(state.players).flatMap((p) =>
        p.synergies.getTopSynergies(3)
      )
      itemsSet = SynergyItemsNoSpecial.filter((i) =>
        isIn(topSynergies, SynergyGivenByItem[i])
      )
      maxCopiesPerItem = 2
    }

    if (encounter === TownEncounters.KANGASKHAN) {
      itemsSet = CraftableNoStonesOrScarves
      maxCopiesPerItem = 1
    }

    if (encounter === TownEncounters.ELECTIVIRE) {
      itemsSet = Tools
      maxCopiesPerItem = 2
    }

    if (encounter === TownEncounters.CHANSEY) {
      itemsSet = [Item.EGG_FOR_SELL]
      nbItemsToPick = this.alivePlayers.length
      maxCopiesPerItem = 99
    }

    if (encounter === TownEncounters.CELEBI) {
      itemsSet = [Item.EMERA]
      maxCopiesPerItem = 99
    }

    if (encounter === TownEncounters.DUSKULL) {
      items.push(
        Item.GIMMIGHOUL_COIN,
        Item.GIMMIGHOUL_COIN,
        Item.GIMMIGHOUL_COIN,
        Item.GIMMIGHOUL_COIN
      )
    }

    if (encounter === TownEncounters.MEOWTH) {
      items.push(
        Item.AMULET_COIN,
        Item.AMULET_COIN,
        Item.AMULET_COIN,
        Item.AMULET_COIN
      )
    }

    if (encounter === TownEncounters.CINCCINO) {
      items.push(
        Item.SILK_SCARF,
        Item.SILK_SCARF,
        Item.SILK_SCARF,
        Item.SILK_SCARF
      )
    }

    if (encounter === TownEncounters.LUDICOLO) {
      items.push(
        Item.AQUA_MONICA,
        Item.FIERY_DRUM,
        Item.GRASS_CORNET,
        Item.ICY_FLUTE,
        Item.ROCK_HORN,
        Item.SKY_MELODICA,
        Item.TERRA_CYMBAL
      )
      nbItemsToPick -= 1
    }

    if (encounter === TownEncounters.SABLEYE) {
      items.push(...pickNRandomIn(SynergyGems, 4))
    }

    if (encounter === TownEncounters.OMANYTE) {
      items.push(...pickNRandomIn(FossilStones, 4))
    }

    for (let j = 0; j < nbItemsToPick; j++) {
      let item: Item,
        count: number,
        tries = 0
      do {
        item = pickRandomIn(itemsSet)
        count = items.filter((i) => i === item).length
        tries++
      } while (count >= maxCopiesPerItem && tries < 10)
      items.push(item)
    }

    if (itemsSet === CraftableItemsNoScarves) {
      while (items.filter((i) => isIn(SynergyStones, i)).length > 3) {
        // ensure that there are at most 3 synergy stones in the carousel
        const index = items.findIndex((i) => isIn(SynergyStones, i))
        items[index] = pickRandomIn(CraftableNoStonesOrScarves)
      }
    } else if (itemsSet === ItemComponentsNoFossilOrScarf && chance(0.8)) {
      // max 1 random fossil stone, added with 80% chance
      items.push(pickRandomIn(FossilStones))
    }

    return shuffleArray(items)
  }

  pickRandomSynergySymbols(stageLevel: number, room: GameRoom) {
    if (stageLevel === 0) {
      const symbols = pickNRandomIn(
        SynergyArray.filter((s) => s !== Synergy.STELLAR),
        3 * ((this.avatars?.size ?? 8) + 1)
      )
      //logger.debug(`symbols chosen for player ${player.name}`, symbols)
      symbols.forEach((type, i) => {
        const symbol = new SynergySymbol(this.centerX, this.centerY, type, i)
        this.symbols?.set(symbol.id, symbol)
      })
    } else {
      this.avatars?.forEach((avatar) => {
        const player = this.alivePlayers.find((p) => p.id === avatar.id)!
        const synergiesUsable = SynergyArray.filter((type) => {
          if (type === Synergy.STELLAR) return false // Stellar symbols cannot appear on portals
          if (type === Synergy.BABY && stageLevel === 20) return false // no baby legendaries
          return true
        })
        const synergiesTiers: [Synergy, number][] = Array.from(player.synergies)
          .filter(([type, value]) => synergiesUsable.includes(type))
          .map(([type, value]) => {
            let tier = getSynergyTier(player.synergies, type)
            // lowering down low thresholds synergies
            if (type === Synergy.LIGHT) {
              tier = [0, 1, 1, 2, 3][tier]
            }
            if (type === Synergy.FLORA) {
              tier = [0, 1, 2, 3, 3][tier]
            }
            if (stageLevel === 20 && type === Synergy.GOURMET) {
              // not enough legendaries of that type
              tier = max(2)(tier)
            }
            return [type, tier] as [Synergy, number]
          })
          .sort(([typeA, tierA], [typeB, tierB]) => {
            const levelA = player.synergies.get(typeA) ?? 0
            const levelB = player.synergies.get(typeB) ?? 0
            if (tierA !== tierB) {
              return tierB - tierA
            } else if (levelA !== levelB) {
              return levelB - levelA
            } else {
              // favor synergies with the least distribution (should be at the end of the list)
              return SynergyArray.indexOf(typeB) - SynergyArray.indexOf(typeA)
            }
          })

        /*logger.debug(
          "Synergies sorted",
          synergiesTriggerLevels.map(([t, l]) => `${t}:${l}`).join(", ")
        )*/

        let candidatesSymbols: Synergy[] = []
        const MIN_SYMBOLS_POOL_SIZE = 4
        const MAX_SYMBOLS_POOL_SIZE = 7
        const MAX_SYMBOLS_OF_THE_SAME_TYPE = this.alivePlayers.length
        const getNbOfType = (type: Synergy) =>
          candidatesSymbols.filter((t) => t === type).length

        synergiesTiers.forEach(([type, level]) => {
          // add as many symbols as synergy levels reached
          if (getNbOfType(type) >= MAX_SYMBOLS_OF_THE_SAME_TYPE) return
          candidatesSymbols.push(...new Array(level).fill(type))
        })
        //logger.debug("symbols from synergies", candidatesSymbols)
        if (candidatesSymbols.length < MIN_SYMBOLS_POOL_SIZE) {
          // complete with random other incomplete synergies
          const incompleteSynergies = synergiesTiers
            .filter(
              ([type, level]) =>
                level === 0 &&
                player.synergies.get(type)! > 0 &&
                getNbOfType(type) < MAX_SYMBOLS_OF_THE_SAME_TYPE
            )
            .map(([type, _level]) => type)
          candidatesSymbols.push(
            ...pickNRandomIn(
              incompleteSynergies,
              MIN_SYMBOLS_POOL_SIZE - candidatesSymbols.length
            )
          )
          /*logger.debug(
            "completing symbols with incomplete synergies",
            incompleteSynergies
          )*/
        }
        while (candidatesSymbols.length < MIN_SYMBOLS_POOL_SIZE) {
          // if still incomplete, complete with random
          candidatesSymbols.push(
            pickRandomIn(
              synergiesUsable.filter(
                (type) => getNbOfType(type) < MAX_SYMBOLS_OF_THE_SAME_TYPE
              )
            )
          )
          /*logger.debug(
            "completing symbols with random synergies",
            candidatesSymbols
          )*/
        }

        candidatesSymbols = candidatesSymbols.slice(0, MAX_SYMBOLS_POOL_SIZE)
        //logger.debug("final candidates symbols", candidatesSymbols)
        const symbols = pickNRandomIn(candidatesSymbols, NB_SYMBOLS_PER_PLAYER)
        //logger.debug(`symbols chosen for player ${player.name}`, symbols)
        symbols.forEach((type, i) => {
          const symbol = new SynergySymbol(avatar.x, avatar.y, type, i)
          this.symbols?.set(symbol.id, symbol)
        })
      })
    }

    // randomly distribute symbols across portals
    const portalIds = shuffleArray(schemaKeys(this.portals!))
    const symbols = shuffleArray(schemaValues(this.symbols!))
    this.symbolsByPortal = new Map()

    symbols.forEach((symbol, i) => {
      const portalId = portalIds[i % portalIds.length]
      this.symbolsByPortal.set(portalId, [
        ...(this.symbolsByPortal.get(portalId) ?? []),
        symbol
      ])
      room.clock.setTimeout(
        () => {
          symbol.index = Math.floor(i / portalIds.length)
          symbol.portalId = portalId
        },
        1500 * (i / symbols.length)
      )
    })

    // assign a map to each portal
    const maps = new Set(Object.values(DungeonPMDO))
    this.portals?.forEach((portal) => {
      const symbols = this.symbolsByPortal.get(portal.id)
      const portalSynergies = (symbols ?? []).map((s) => s.synergy)
      let nbMaxInCommon = 0,
        candidateMaps: DungeonPMDO[] = []
      maps.forEach((map) => {
        const synergies = RegionDetails[map].synergies
        const inCommon = synergies.filter((s) => portalSynergies.includes(s))

        if (inCommon.length > nbMaxInCommon) {
          nbMaxInCommon = inCommon.length
          candidateMaps = [map]
        } else if (inCommon.length === nbMaxInCommon) {
          candidateMaps.push(map)
        }
      })

      portal.map = pickRandomIn(candidateMaps)
      maps.delete(portal.map) // a map can't be taken twice
    })
  }

  applyVector(id: string, x: number, y: number) {
    const avatar = this.avatars?.get(id)
    if (avatar && avatar.timer <= 0) {
      avatar.targetX = avatar.x + x
      avatar.targetY = avatar.y - y
      this.updatePlayerVector(id)
    }
  }

  updatePlayerVector(id: string) {
    const avatar = this.avatars?.get(id)
    const body = this.bodies.get(id)
    if (body && avatar && avatar.timer <= 0) {
      if (!avatar.itemId) {
        body.isStatic = false
        body.collisionFilter.mask = 1 // activate collision if moving avatar without item
      }

      const distanceToTarget = Math.sqrt(
        (avatar.targetX - avatar.x) ** 2 + (avatar.targetY - avatar.y) ** 2
      )
      if (distanceToTarget > PLAYER_VELOCITY) {
        avatar.action = PokemonActionState.WALK
        let moveVector = Vector.sub(
          Vector.create(avatar.targetX, avatar.targetY),
          Vector.create(avatar.x, avatar.y)
        )
        avatar.orientation = getOrientation(
          0,
          0,
          moveVector.x,
          -1 * moveVector.y
        )
        moveVector = Vector.normalise(moveVector)
        moveVector = Vector.mult(moveVector, PLAYER_VELOCITY)
        Body.setVelocity(body, moveVector)
      } else {
        avatar.action = PokemonActionState.IDLE
        Body.setVelocity(body, Vector.create(0, 0))
      }
    }
  }

  stop(state: GameState) {
    const players: MapSchema<Player> = state.players
    const encounter = state.townEncounter
    this.bodies.forEach((body, key) => {
      Composite.remove(this.engine.world, body)
      this.bodies.delete(key)
    })
    this.avatars!.forEach((avatar) => {
      const player = players.get(avatar.id)
      if (
        avatar.itemId === "" &&
        player &&
        !player.isBot &&
        this.items &&
        !(
          encounter &&
          encounter in TownEncounterSellPrice &&
          state.specialGameRule !== SpecialGameRule.TOWN_FESTIVAL
        )
      ) {
        // give a random item if none was taken
        const remainingItems = [...this.items.entries()].filter(
          ([_itemId, item]) => item.avatarId === ""
        )
        if (remainingItems.length > 0) {
          const [itemId, item] = pickRandomIn(remainingItems)
          avatar.itemId = itemId
          item.avatarId = avatar.id
        }
      }

      if (avatar.portalId === "") {
        // random propositions if no portal was taken
        avatar.portalId = "random"
        if (state.stageLevel === 0 && this.portals) {
          // for initial portal, force to pick one of the portals not taken
          avatar.portalId = pickRandomIn(
            schemaValues(this.portals).filter((p) => p.avatarId === "")
          ).id
        }
      }

      if (avatar.itemId) {
        const item = this.items?.get(avatar.itemId)
        if (item && player && !player.isBot) {
          if (item.name === Item.EGG_FOR_SELL) {
            giveRandomEgg(player, false)
          } else if (item.name === Item.EMERA) {
            player.atlasManager.emera += 1
          } else if (item.name === Item.GIMMIGHOUL_COIN) {
            player.items.push(item.name)
            player.addMoney(5, true, null)
          } else if (isIn(SynergyGems, item.name)) {
            const type = SynergyGivenByGem[item.name]
            player.bonusSynergies.set(
              type,
              (player.bonusSynergies.get(type) ?? 0) + 1
            )
            player.items.push(item.name)
            player.updateSynergies()
          } else {
            player.items.push(item.name)
          }
        }
      }

      if (player && PortalCarouselStages.includes(state.stageLevel)) {
        if (avatar.portalId && this.portals?.has(avatar.portalId)) {
          const portal = this.portals.get(avatar.portalId)!
          if (portal.map !== player.map) {
            const previousMap = player.map
            player.map = portal.map
            player.regions.push(portal.map)
            player.updateRegionalPool(state, true, previousMap)
            const newBerryTreeTypes = pickNRandomIn(NonSpecialBerries, 3)
            for (let i = 0; i < player.berryTreesType.length; i++) {
              player.berryTreesType[i] = newBerryTreeTypes[i]
              player.berryTreesStages[i] = 0
            }
          }
        }

        const symbols = this.symbolsByPortal.get(avatar.portalId) ?? []
        const portalSynergies = symbols.map((s) => s.synergy)
        if (
          state.specialGameRule === SpecialGameRule.DO_IT_ALL_YOURSELF &&
          state.stageLevel === 0
        ) {
          const avatar = spawnDIAYAvatar(player)
          player.board.set(avatar.id, avatar)
          avatar.onAcquired(player)
        } else if (state.stageLevel === PortalCarouselStages[2]) {
          player.atlasManager.assignLegendaries(player, portalSynergies)
        } else if (state.stageLevel === PortalCarouselStages[1]) {
          assignUniquePropositions(player, portalSynergies)
        } else {
          assignStarters(player, state, portalSynergies)
        }
      }

      this.avatars!.delete(avatar.id)
    })

    if (this.items) {
      this.items.forEach((item) => {
        this.items!.delete(item.id)
      })
    }

    if (this.portals) {
      this.portals.forEach((portal) => {
        this.portals!.delete(portal.id)
      })
    }

    if (this.symbols) {
      this.symbols.forEach((symbol) => {
        this.symbols!.delete(symbol.id)
      })
    }

    if (state.townEncounter === TownEncounters.WIGGLYTUFF) {
      const candidateMissions = MissionOrders.filter(
        (m) =>
          m !== Item.MISSION_ORDER_BLACK &&
          (!state.shinyEncounter || m !== Item.MISSION_ORDER_GOLD)
      )
      this.alivePlayers.forEach((player) => {
        player.choices.push(
          new PlayerChoice({
            type: "mission_order",
            items: pickNRandomIn(candidateMissions, 3)
          })
        )
      })
    }

    if (
      state.stageLevel === 17 &&
      state.townEncounter === TownEncounters.GROVYLE
    ) {
      state.stageLevel += 2
    }
  }
}
