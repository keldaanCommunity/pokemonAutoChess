import { getStateCallbacks, type Room } from "@colyseus/sdk"
import firebase from "firebase/compat/app"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"
import { toast } from "react-toastify"
import {
  getCurrentGameEvent,
  MinStageForGameToCount,
  RegionDetails
} from "../../../config"
import type { IPokemonRecord } from "../../../models/colyseus-models/game-record"
import type Player from "../../../models/colyseus-models/player"
import type { Wanderer } from "../../../models/colyseus-models/wanderer"
import { PVEStages } from "../../../models/pve-stages"
import type AfterGameState from "../../../rooms/states/after-game-state"
import type GameState from "../../../rooms/states/game-state"
import {
  type IAfterGamePlayer,
  type IAtlasManager,
  type IBoardEvent,
  type IDps,
  type IDragDropCombineMessage,
  type IDragDropItemMessage,
  type IDragDropMessage,
  type IExperienceManager,
  type IPlayer,
  Role,
  Transfer
} from "../../../types"
import { CloseCodes, CloseCodesMessages } from "../../../types/enum/CloseCodes"
import { ConnectionStatus } from "../../../types/enum/ConnectionStatus"
import { GamePhaseState, Team } from "../../../types/enum/Game"
import type { Item } from "../../../types/enum/Item"
import { Passive } from "../../../types/enum/Passive"
import type { Pkm } from "../../../types/enum/Pokemon"
import type { Synergy } from "../../../types/enum/Synergy"
import { GameEvent } from "../../../types/events"
import type { NonFunctionPropNames } from "../../../types/HelperTypes"
import type { DisplayText } from "../../../types/strings/DisplayText"
import type { ErrorMessage } from "../../../types/strings/ErrorMessage"
import { getAvatarString } from "../../../utils/avatar"
import { logger } from "../../../utils/logger"
import { schemaValues } from "../../../utils/schemas"
import { displayCombatText } from "../game/components/damage-number"
import GameContainer from "../game/game-container"
import { isReplayRoom } from "../game/replay-room-id"
import type GameScene from "../game/scenes/game-scene"
import {
  selectConnectedPlayer,
  selectSpectatedPlayer,
  useAppDispatch,
  useAppSelector
} from "../hooks"
import { getNextFight } from "../models/matchup-odds"

import { authenticateUser, client, joinGame, rooms } from "../network"
import { usePreference } from "../preferences"
import store from "../stores"
import {
  addDpsMeter,
  addPlayer,
  changeDpsMeter,
  changePlayer,
  changeShop,
  leaveGame,
  removeDpsMeter,
  removePlayer,
  setAdditionalPokemons,
  setEmotesUnlocked,
  setFinishedFightPlayerIds,
  setGameMode,
  setInterest,
  setLife,
  setLoadingProgress,
  setMaxInterest,
  setMoney,
  setNextFight,
  setNoELO,
  setPhase,
  setPodium,
  setRoundTime,
  setShopFreeRolls,
  setShopLocked,
  setSpecialGameRule,
  setSpectatorCount,
  setStageLevel,
  setStreak,
  setSynergies,
  setWeather,
  updateAtlasManager,
  updateExperienceManager
} from "../stores/GameStore"
import {
  setConnectionStatus,
  setErrorAlertMessage
} from "../stores/NetworkStore"
import GameAtlas from "./component/game/game-atlas"
import GameChoice from "./component/game/game-choice"
import GameDpsMeter from "./component/game/game-dps-meter"
import GameExpeditions from "./component/game/game-expeditions"
import GameFinalRank from "./component/game/game-final-rank"
import GameLoadingScreen from "./component/game/game-loading-screen"
import GamePlayers from "./component/game/game-players"
import { clearPortraitBase64Cache } from "./component/game/game-pokemon-portrait"
import GameShop from "./component/game/game-shop"
import GameSpectatePlayerInfo from "./component/game/game-spectate-player-info"
import GameStageInfo from "./component/game/game-stage-info"
import GameSynergies from "./component/game/game-synergies"
import GameToasts from "./component/game/game-toasts"
import { MainSidebar } from "./component/main-sidebar/main-sidebar"
import { Modal } from "./component/modal/modal"
import SpindaWheel from "./component/spinda-wheel/spinda-wheel"
import { SystemNotifications } from "./component/system/system-notifications"
import { playMusic, preloadMusic } from "./utils/audio"
import { LocalStoreKeys, localStore } from "./utils/store"
import {
  transformBoardCoordinates,
  transformEntityCoordinates
} from "./utils/utils"

let gameContainer: GameContainer

// re-attach hook for the replay viewer's seek (see reattachReplayRoom)
let reattachReplayRoomImpl:
  | ((room: Room<GameState>, spectatedPlayerId?: string) => void)
  | null = null
export function reattachReplayRoom(
  room: Room<GameState>,
  spectatedPlayerId?: string
) {
  reattachReplayRoomImpl?.(room, spectatedPlayerId)
}

export function getGameScene(): GameScene | undefined {
  return gameContainer?.game?.scene?.getScene<GameScene>("gameScene") as
    | GameScene
    | undefined
}

export function getGameContainer(): GameContainer {
  return gameContainer
}

export function cyclePlayers(delta: number, byRank = false) {
  const players = schemaValues(gameContainer.room?.state.players)
  let newPlayer: Player
  if (byRank) {
    const playersByRank = [...players].sort((a, b) => a.rank - b.rank)
    newPlayer =
      playersByRank[
        (playersByRank.findIndex(
          (p) => p.id === gameContainer.playerIdSpectated
        ) +
          delta +
          playersByRank.length) %
          playersByRank.length
      ]
  } else {
    newPlayer =
      players[
        (players.findIndex((p) => p.id === gameContainer.playerIdSpectated) +
          delta +
          players.length) %
          players.length
      ]
  }
  if (newPlayer) {
    playerClick(newPlayer.id)
  }
}

export function playerClick(id: string) {
  const scene = getGameScene()
  gameContainer?.room?.send(Transfer.SPECTATE, id)
  if (scene?.spectate) {
    if (gameContainer?.room?.state?.players) {
      const spectatedPlayer = gameContainer?.room?.state?.players.get(id)
      if (spectatedPlayer) {
        gameContainer.setPlayer(spectatedPlayer)

        const simulation = gameContainer?.room?.state.simulations.get(
          spectatedPlayer.simulationId
        )
        if (simulation) {
          gameContainer.setSimulation(simulation)
        }
      }

      gameContainer?.gameScene?.board?.updateScoutingAvatars()
    }
  }
}

function showMoneyToast(value: number) {
  toast(
    <div className="toast-player-income">
      <span style={{ verticalAlign: "middle" }}>+{value}</span>
      <img className="icon-money" src="/assets/icons/money.svg" alt="$" />
    </div>,
    { containerId: "toast-money" }
  )
}

export default function Game() {
  const dispatch = useAppDispatch()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const connectionStatus = useAppSelector(
    (state) => state.network.connectionStatus
  )
  const room: Room<GameState> | undefined = rooms.game
  const uid: string = useAppSelector((state) => state.network.uid)
  const spectatedPlayerId: string = useAppSelector(
    (state) => state.game.playerIdSpectated
  )
  const connectedPlayer = useAppSelector(selectConnectedPlayer)
  const players = useAppSelector((state) => state.game.players)
  const spectatedPlayer = useAppSelector(selectSpectatedPlayer)
  const spectate = spectatedPlayerId !== uid || !spectatedPlayer?.alive

  const initialized = useRef<boolean>(false)
  const connecting = useRef<boolean>(false)
  const connected = useRef<boolean>(false)
  const [loaded, setLoaded] = useState<boolean>(false)
  const [connectError, setConnectError] = useState<string>("")
  const [showSurrenderConfirm, setShowSurrenderConfirm] = useState(false)
  const [finalRank, setFinalRank] = useState<number>(0)

  enum FinalRankVisibility {
    HIDDEN,
    VISIBLE,
    CLOSED
  }
  const [finalRankVisibility, setFinalRankVisibility] =
    useState<FinalRankVisibility>(FinalRankVisibility.HIDDEN)
  const [spindaSpin, setSpindaSpin] = useState<{
    id: string
    rewards: string[]
    finalAngle: number
  } | null>(null)
  const container = useRef<HTMLDivElement>(null)

  const currentGameEvent = getCurrentGameEvent()

  const MAX_ATTEMPS_RECONNECT = 3

  const connectToGame = useCallback(
    async (attempts = 1) => {
      logger.debug(
        `connectToGame attempt ${attempts} / ${MAX_ATTEMPS_RECONNECT}`
      )
      const cachedReconnectionToken = localStore.get(
        LocalStoreKeys.RECONNECTION_GAME
      )?.reconnectionToken
      if (cachedReconnectionToken) {
        connecting.current = true
        const statusMessage = document.querySelector("#status-message")
        if (statusMessage) {
          statusMessage.textContent = `Connecting to game...`
        }

        client
          .reconnect<GameState>(cachedReconnectionToken)
          .then((room: Room) => {
            joinGame(room, 60 * 60) // once in game, reconnection token is valid for 1 hour
            connected.current = true
            connecting.current = false
            dispatch(setConnectionStatus(ConnectionStatus.CONNECTED))
          })
          .catch((error) => {
            if (attempts < MAX_ATTEMPS_RECONNECT) {
              setTimeout(async () => await connectToGame(attempts + 1), 1000)
            } else {
              let connectError = error.message
              if (error.code === 4212) {
                // room disposed
                connectError = "This game does no longer exists"
              }
              //TODO: handle more known error codes with informative messages
              setConnectError(connectError)
              dispatch(setConnectionStatus(ConnectionStatus.CONNECTION_FAILED))
              logger.error("reconnect error", error)
            }
          })
      } else {
        navigate("/") // no reconnection token, login again
      }
    },
    [client, dispatch]
  )

  const leave = useCallback(
    async (hasSurrendered: boolean) => {
      if (gameContainer && gameContainer.game) {
        gameContainer.game.destroy(true)
      }

      if (isReplayRoom(room)) {
        gameContainer.gameScene?.music?.destroy()
        navigate("/lobby")
        return
      }
      const afterPlayers: IAfterGamePlayer[] = []

      const token = await firebase.auth().currentUser?.getIdToken()

      const nbPlayers = room?.state.players.size ?? 0
      const hasLeftBeforeEnd =
        connectedPlayer?.alive === true && room?.state?.gameFinished === false

      if (nbPlayers > 0) {
        room?.state.players.forEach((p) => {
          const afterPlayer: IAfterGamePlayer = {
            elo: p.elo,
            games: p.games,
            name: p.name,
            id: p.id,
            rank: p.rank,
            avatar: p.avatar,
            title: p.title,
            role: p.role,
            pokemons: [] as IPokemonRecord[],
            synergies: [] as { name: Synergy; value: number }[],
            gameStats: p.gameStats
          }

          const allSynergies: { name: Synergy; value: number }[] = []
          p.synergies.forEach((v, k) => {
            allSynergies.push({ name: k as Synergy, value: v })
          })

          allSynergies.sort((a, b) => b.value - a.value)
          afterPlayer.synergies = allSynergies.slice(0, 5)

          if (p.board && p.board.size > 0) {
            p.board.forEach((pokemon) => {
              if (
                pokemon.positionY != 0 &&
                pokemon.passive !== Passive.INANIMATE
              ) {
                afterPlayer.pokemons.push({
                  avatar: getAvatarString(
                    pokemon.index,
                    pokemon.shiny,
                    pokemon.emotion
                  ),
                  items: pokemon.items.toArray(),
                  name: pokemon.name
                })
              }
            })
          }

          afterPlayers.push(afterPlayer)
        })
      }

      const eligibleToXP =
        nbPlayers >= 2 &&
        (room?.state.stageLevel ?? 0) >= MinStageForGameToCount
      const eligibleToELO =
        nbPlayers >= 2 &&
        ((room?.state.stageLevel ?? 0) >= MinStageForGameToCount ||
          hasLeftBeforeEnd) &&
        !room?.state.noElo &&
        afterPlayers.filter((p) => p.role !== Role.BOT).length >= 2
      const gameMode = room?.state.gameMode

      const r = await client.create<AfterGameState>("after-game", {
        players: afterPlayers,
        idToken: token,
        eligibleToXP,
        eligibleToELO,
        gameMode
      })
      localStore.set(
        LocalStoreKeys.RECONNECTION_AFTER_GAME,
        { reconnectionToken: r.reconnectionToken, roomId: r.roomId },
        30
      )
      if (r.connection.isOpen) {
        await r.leave(false)
      }
      dispatch(leaveGame())
      navigate("/after")
      if (rooms.game?.connection.isOpen) {
        // can't use "room" variable in scope here because the back button's popstate listener keeps the leave() of the first render, where `room` is still undefined
        rooms.game.leave()
      }
    },
    [client, dispatch, room]
  )

  const onClickLeave = useCallback(() => {
    if (isReplayRoom(rooms.game)) {
      // a replay exits straight to the lobby (the live leave() would hit the /after flow)
      rooms.game.pause()
      getGameScene()?.music?.destroy()
      navigate("/lobby")
      return
    } else if (
      connectedPlayer &&
      connectedPlayer.life > 0 &&
      players.filter((p) => p.life > 0).length > 1
    ) {
      setShowSurrenderConfirm(true)
    } else {
      leave(false) // leaving as player eliminated or spectator
    }
  }, [connectedPlayer, players, rooms.game])

  const surrender = useCallback(() => {
    const game = rooms.game
    if (game?.connection.isOpen && !isReplayRoom(game)) {
      // without this request the server waits 5 minutes for a reconnection instead of surrendering
      game
        .request("surrender", undefined, { timeout: 3000 })
        .then((serverSaidOK) => {
          if (serverSaidOK) leave(true)
        })
        .catch(() => {})
    }
  }, [rooms.game])

  const spectateTillTheEnd = () => {
    setFinalRankVisibility(FinalRankVisibility.CLOSED)
    gameContainer.spectate = true
    if (gameContainer.gameScene) {
      gameContainer.gameScene.spectate = true
      // rerender to make items and units not dragable anymore
      gameContainer.gameScene?.board?.renderBoard(false)
      gameContainer.gameScene?.itemsContainer?.render(
        gameContainer.player!.items
      )
    }
  }

  useEffect(() => {
    // create a history entry to prevent back button switching page immediately, and leave game properly instead
    window.history.pushState(null, "", window.location.href)
    const confirmLeaveOnURLChange = () => {
      if (confirm(t("confirm_leave_game"))) {
        leave(false)
      } else {
        // push again another entry to prevent back button from switching page, effectively canceling the back action
        window.history.pushState(null, "", window.location.href)
      }
    }
    // when pressing back button, properly leave game
    window.addEventListener("popstate", confirmLeaveOnURLChange)

    // pause video background for performance
    const videoBg = document.getElementById(
      "videobg"
    ) as HTMLVideoElement | null
    if (videoBg) {
      videoBg.pause()
      videoBg.style.display = "none"
    }

    const gameElement = container.current

    return () => {
      if (videoBg) {
        videoBg.play()
        videoBg.style.display = "block"
      }
      window.removeEventListener("popstate", confirmLeaveOnURLChange)
      if (!gameElement?.isConnected) {
        // a real unmount; StrictMode's dev remount keeps the element
        getGameScene()?.music?.destroy()
        gameContainer?.game?.destroy(true)
      }
    }
  }, [])

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        getGameScene()?.board?.clearBoard()
      } else {
        getGameScene()?.board?.renderBoard(false)
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [])

  useEffect(() => {
    try {
      fetch("/leaderboards")
        .then((res) => res.json())
        .then((data) => {
          dispatch(setPodium(data.leaderboard.slice(0, 3)))
        })
    } catch (e) {
      console.error("error fetching leaderboard", e)
    }
  }, [])

  useEffect(() => {
    // clear on entry too, in case the last game's destroy never ran
    clearPortraitBase64Cache()
    const connect = () => {
      logger.debug("connecting to game")
      authenticateUser().then(async (user) => {
        if (user && !connecting.current) {
          connecting.current = true
          await connectToGame()
        }
      })
    }

    if (rooms.game?.connection.isOpen) {
      connected.current = true
      dispatch(setConnectionStatus(ConnectionStatus.CONNECTED))
    }

    if (!connected.current) {
      connect()
    } else if (
      !initialized.current &&
      room != undefined &&
      container?.current
    ) {
      logger.debug("initializing game")
      initialized.current = true

      gameContainer = new GameContainer(container.current, uid, room)

      const gameElm = document.getElementById("game")
      gameElm?.addEventListener(Transfer.DRAG_DROP, ((
        event: CustomEvent<IDragDropMessage>
      ) => {
        gameContainer.onDragDrop(event)
      }) as EventListener)
      gameElm?.addEventListener(Transfer.DRAG_DROP_ITEM, ((
        event: CustomEvent<IDragDropItemMessage>
      ) => {
        gameContainer.onDragDropItem(event)
      }) as EventListener)
      gameElm?.addEventListener(Transfer.DRAG_DROP_COMBINE, ((
        event: CustomEvent<IDragDropCombineMessage>
      ) => {
        gameContainer.onDragDropCombine(event)
      }) as EventListener)

      // per-room bindings, extracted so a seek can re-bind them to a fresh room without rebuilding the scene
      const bindRoom = (room: Room<GameState>) => {
        let previousFightCount = 0
        const updateNextFight = () =>
          dispatch(setNextFight(getNextFight(room.state)))
        const updateFinishedFights = () =>
          dispatch(
            setFinishedFightPlayerIds(
              schemaValues(room.state.players)
                .filter((p) => p.alive && p.history.length > previousFightCount)
                .map((p) => p.id)
            )
          )
        dispatch(setNextFight(null))
        dispatch(setFinishedFightPlayerIds([]))

        room.onMessage(Transfer.LOADING_COMPLETE, () => {
          setLoaded(true)
        })

        room.onMessage(Transfer.FINAL_RANK, (finalRank) => {
          setFinalRank(finalRank)
          if (!isReplayRoom(room))
            setFinalRankVisibility(FinalRankVisibility.VISIBLE)
        })

        room.onMessage(Transfer.PRELOAD_MAPS, async (maps) => {
          logger.info("preloading maps", maps)
          const gameScene = getGameScene()
          if (gameScene) {
            await gameScene.preloadMaps(maps)
            gameScene.load
              .once("complete", () => {
                if (room.state.phase !== GamePhaseState.TOWN) {
                  // map loaded after the end of the portal carousel stage, we swap it now. better later than never
                  gameContainer &&
                    gameContainer.player &&
                    gameScene.setMap(gameContainer.player.map)
                }
              })
              .start()
          }
        })

        room.onMessage(Transfer.SHOW_EMOTE, (message) => {
          const g = getGameScene()
          if (
            g?.minigameManager?.pokemons?.size &&
            g.minigameManager.pokemons.size > 0
          ) {
            // early return here to prevent showing animation twice
            return g.minigameManager?.showEmote(message.id, message?.emote)
          }

          if (g && g.board) {
            g.board.showEmote(message.id, message?.emote)
          }
        })

        room.onMessage(
          Transfer.COOK,
          async (message: { pokemonId: string; dishes: Item[] }) => {
            const g = getGameScene()
            if (g && g.board) {
              const pokemon = g.board.pokemons.get(message.pokemonId)
              if (pokemon) {
                pokemon.cookAnimation(message.dishes)
              }
            }
          }
        )

        room.onMessage(
          Transfer.DIG,
          async (message: { pokemonId: string; buriedItem: Item | null }) => {
            setTimeout(() => {
              const g = getGameScene()
              if (g && g.board) {
                const pokemon = g.board.pokemons.get(message.pokemonId)
                if (pokemon) {
                  pokemon.digAnimation(message.buriedItem)
                }
              }
            }, 500)
          }
        )

        room.onMessage(Transfer.POKEMON_DAMAGE, (message) => {
          gameContainer.handleDisplayDamage(message)
        })

        room.onMessage(Transfer.ABILITY, (message) => {
          gameContainer.handleDisplayAbility(message)
        })

        room.onMessage(Transfer.POKEMON_HEAL, (message) => {
          gameContainer.handleDisplayHeal(message)
        })

        room.onMessage(Transfer.PLAYER_DAMAGE, (value) => {
          toast(
            <div className="toast-player-damage">
              <span style={{ verticalAlign: "middle" }}>-{value}</span>
              <img className="icon-life" src="/assets/ui/heart.png" alt="❤" />
            </div>,
            { containerId: "toast-life" }
          )
        })

        room.onMessage(Transfer.PLAYER_INCOME, showMoneyToast)

        room.onMessage(Transfer.BOARD_EVENT, (event: IBoardEvent) => {
          if (gameContainer.game) {
            const g = getGameScene()
            if (g?.battle?.simulation?.id === event.simulationId) {
              g.battle.displayBoardEvent(event)
            }
          }
        })

        room.onMessage(Transfer.CLEAR_BOARD_EVENT, (event: IBoardEvent) => {
          //logger.debug("Received CLEAR_BOARD_EVENT", event)
          if (gameContainer.game) {
            const g = getGameScene()
            if (g?.battle?.simulation?.id === event.simulationId) {
              g.battle.removeBoardEvent(event)
            }
          }
        })

        room.onMessage(
          Transfer.CLEAR_BOARD,
          (event: { simulationId: string }) => {
            if (gameContainer.game) {
              const g = getGameScene()
              if (g?.battle?.simulation?.id === event.simulationId) {
                g.battle.clearBoardEvents()
              }
            }
          }
        )

        room.onMessage(Transfer.SIMULATION_STOP, () => {
          if (gameContainer.game) {
            const g = getGameScene()
            if (g && g.battle) {
              g.battle.clear()
            }
          }
        })

        room.onMessage(
          Transfer.DOUBLE_UP_REINFORCEMENT_SENT,
          ({ partnerPlayerId }: { partnerPlayerId: string }) => {
            const partnerPlayer = room.state.players.get(partnerPlayerId)
            if (!partnerPlayer) return
            const simulation = room.state.simulations.get(
              partnerPlayer.simulationId
            )
            if (!simulation) return
            getGameScene()?.battle?.clear()
            gameContainer.setPlayer(partnerPlayer)
            gameContainer.setSimulation(simulation)
            room.send(Transfer.SPECTATE, partnerPlayerId)
          }
        )

        room.onMessage(Transfer.TRADE_ACCEPT, (playerIds: string[]) => {
          if (playerIds.includes(store.getState().game.playerIdSpectated)) {
            getGameScene()?.board?.tradingPlatform?.showTradeAnimation()
          }
        })

        room.onMessage(Transfer.DRAG_DROP_CANCEL, (message) =>
          gameContainer.handleDragDropCancel(message)
        )

        room.onMessage(Transfer.GAME_END, () => {
          // replay: GAME_END is a recorded frame, skip the live leave flow
          if (isReplayRoom(room)) return
          leave(false)
        })

        room.onMessage(
          Transfer.DISPLAY_TEXT,
          (message: {
            text: DisplayText
            id: string
            x: number
            y: number
          }) => {
            const g = getGameScene()
            const isInBattle = g?.battle?.simulation?.id === message.id
            if ((isInBattle || message.id === uid) && message.text) {
              const label = t(message.text).toUpperCase()
              if (isInBattle && g?.battle) {
                // the name of an ability picked at random: it takes longer to read
                const [x, y] = transformEntityCoordinates(
                  message.x,
                  message.y,
                  g.battle.flip
                )
                displayCombatText(g, {
                  x,
                  y,
                  label,
                  color: "#ffffff",
                  duration: 1500
                })
              } else {
                const [x, y] = transformBoardCoordinates(message.x, message.y)
                gameContainer.gameScene?.board?.displayText(x, y, label, true)
              }
            }
          }
        )

        room.onDrop((code) => {
          if (code >= 1001 && code <= 1015) {
            // Between 1001 and 1015 - Abnormal socket shutdown
            if (connectionStatus === ConnectionStatus.CONNECTED) {
              dispatch(setConnectionStatus(ConnectionStatus.CONNECTION_LOST))
            }
          }
        })

        room.onReconnect(() => {
          dispatch(setConnectionStatus(ConnectionStatus.CONNECTED))
        })

        room.onLeave((code) => {
          const shouldGoToLobby = [
            CloseCodes.ROOM_DELETED,
            CloseCodes.USER_BANNED
          ].includes(code)
          if (shouldGoToLobby) {
            const errorMessage = CloseCodesMessages[code] as
              | ErrorMessage
              | undefined
            if (errorMessage) {
              dispatch(setErrorAlertMessage(t(`errors.${errorMessage}`)))
            }

            const scene = getGameScene()
            if (scene?.music) scene.music.destroy()
            navigate("/lobby")
          } else {
            dispatch(setConnectionStatus(ConnectionStatus.CONNECTION_FAILED))
          }
        })

        const $ = getStateCallbacks(room)
        const $state = $(room.state)

        $state.listen("gameMode", (mode) => {
          dispatch(setGameMode(mode))
        })

        $state.listen("roundTime", (value) => {
          dispatch(setRoundTime(value))
          const stageLevel = room.state.stageLevel ?? 0
          if (
            room.state.phase === GamePhaseState.PICK &&
            stageLevel in PVEStages === false &&
            value < 5 &&
            gameContainer.gameScene?.room === room &&
            gameContainer.gameScene?.board &&
            !gameContainer.gameScene.board.portal
          ) {
            gameContainer.gameScene.board.addPortal()
          }
        })

        $state.listen("phase", (newPhase, previousPhase) => {
          if (newPhase === GamePhaseState.FIGHT) {
            // history length before this fight: a seek or reconnect can land after some or every fight ended
            previousFightCount = Math.min(
              room.state.stageLevel - 1,
              ...schemaValues(room.state.players)
                .filter((p) => p.alive)
                .map((p) => p.history.length)
            )
            updateFinishedFights()
          } else {
            updateNextFight()
            dispatch(setFinishedFightPlayerIds([]))
          }
          // if we were spectating partner's fight via reinforcements, go back to our own board
          if (
            newPhase === GamePhaseState.PICK &&
            store.getState().game.playerIdSpectated !== gameContainer.uid &&
            room.state.players.get(gameContainer.uid)?.alive
          ) {
            const myPlayer = room.state.players.get(gameContainer.uid)
            if (myPlayer) {
              gameContainer.setPlayer(myPlayer)
              const simulation = room.state.simulations.get(
                myPlayer.simulationId
              )
              if (simulation) gameContainer.setSimulation(simulation)
              room.send(Transfer.SPECTATE, gameContainer.uid)
            }
          }
          if (gameContainer.game) {
            const g = getGameScene()
            // on a replay seek, listen() fires immediately while g is still the outgoing scene
            if (g && g.room === room) {
              g.updatePhase(newPhase, previousPhase)
            }
          }
          if (newPhase != null) {
            dispatch(setPhase(newPhase))
          }
        })

        $state.listen("stageLevel", (value) => {
          dispatch(setStageLevel(value))
        })

        $state.listen("noElo", (value) => {
          dispatch(setNoELO(value))
        })

        $state.listen("specialGameRule", (value) => {
          dispatch(setSpecialGameRule(value))
        })

        $state.additionalPokemons.onChange(() => {
          dispatch(
            setAdditionalPokemons(schemaValues(room.state.additionalPokemons))
          )
        })

        $state.simulations.onRemove(() => {
          gameContainer.resetSimulation()
        })

        $state.simulations.onAdd((simulation) => {
          gameContainer.initializeSimulation(simulation)
          const $simulation = $(simulation)

          $simulation.listen("weather", (value) => {
            dispatch(setWeather({ id: simulation.id, value: value }))
          })

          const teams = [Team.BLUE_TEAM, Team.RED_TEAM]
          teams.forEach((team) => {
            const $dpsMeter =
              team === Team.BLUE_TEAM
                ? $simulation.blueDpsMeter
                : $simulation.redDpsMeter
            $dpsMeter.onAdd((dps) => {
              dispatch(addDpsMeter({ value: dps, id: simulation.id, team }))
              const $dps = $(dps)
              const fields = [
                "id",
                "name",
                "physicalDamage",
                "specialDamage",
                "trueDamage",
                "heal",
                "shield",
                "physicalDamageReduced",
                "specialDamageReduced",
                "shieldDamageTaken"
              ] satisfies NonFunctionPropNames<IDps>[]
              fields.forEach((field) => {
                $dps.listen(field, (value) => {
                  dispatch(
                    changeDpsMeter({
                      id: dps.id,
                      team,
                      field: field,
                      value: value,
                      simulationId: simulation.id
                    })
                  )
                })
              })
            })

            $dpsMeter.onRemove((dps) => {
              dispatch(
                removeDpsMeter({
                  id: dps.id,
                  team,
                  simulationId: simulation.id
                })
              )
            })
          })
        })

        $state.players.onAdd((player) => {
          dispatch(addPlayer(player))
          gameContainer.initializePlayer(player)
          const $player = $(player)

          if (player.id == uid) {
            dispatch(setInterest(player.interest))
            dispatch(setMaxInterest(player.maxInterest))
            dispatch(setStreak(player.streak))
            dispatch(setShopLocked(player.shopLocked))
            dispatch(setShopFreeRolls(player.shopFreeRolls))
            dispatch(setEmotesUnlocked(player.emotesUnlocked))
            // dispatch the current shop up-front: onChange below only sends later deltas, so binding to an
            // already-populated shop (replay seek or mid-match reconnect) would otherwise render blank
            player.shop.forEach((pkm, index) =>
              dispatch(changeShop({ value: pkm, index }))
            )

            $player.listen("interest", (value) => {
              dispatch(setInterest(value))
            })
            $player.listen("maxInterest", (value) => {
              dispatch(setMaxInterest(value))
            })
            $player.shop.onChange((pkm: Pkm, index: number) => {
              dispatch(changeShop({ value: pkm, index }))
            })
            $player.listen("shopLocked", (value) => {
              dispatch(setShopLocked(value))
            })
            $player.listen("shopFreeRolls", (value) => {
              dispatch(setShopFreeRolls(value))
            })
            $player.listen("money", (value, previousValue) => {
              dispatch(setMoney(value))
              if (value - previousValue >= 30) {
                // show income toast for significant income only
                showMoneyToast(value - previousValue)
              }
            })
            $player.listen("streak", (value) => {
              dispatch(setStreak(value))
            })
            $player.choices.onChange(() => {
              dispatch(
                changePlayer({
                  id: player.id,
                  field: "choices",
                  value: schemaValues(player.choices)
                })
              )
            })
          }
          $player.listen("life", (value, previousValue) => {
            dispatch(setLife({ id: player.id, value: value }))
            if (
              value <= 0 &&
              value !== previousValue &&
              player.id === uid &&
              !spectate &&
              !isReplayRoom(room) &&
              finalRankVisibility === FinalRankVisibility.HIDDEN
            ) {
              setFinalRankVisibility(FinalRankVisibility.VISIBLE)
              getGameScene()?.input.keyboard?.removeAllListeners()
            }
          })

          $player.listen("experienceManager", (experienceManager) => {
            const $experienceManager = $(experienceManager)
            if (player.id === uid) {
              // the schema already holds the new value when a listener fires:
              // pass it as is, the reducer copies its fields into a plain object
              const syncExperienceManager = () =>
                dispatch(updateExperienceManager(experienceManager))
              syncExperienceManager()
              const fields = [
                "experience",
                "expNeeded",
                "level",
                "maxLevel"
              ] satisfies NonFunctionPropNames<IExperienceManager>[]
              fields.forEach((field) => {
                $experienceManager.listen(field, syncExperienceManager)
              })
            }
            $experienceManager.listen("level", (value) => {
              if (value > 1) {
                toast(
                  <p>
                    {t("level")} {value}
                  </p>,
                  {
                    containerId: player.rank.toString(),
                    className: "toast-level-up"
                  }
                )
              }
            })
          })

          $player.listen("atlasManager", (atlasManager) => {
            const $atlasManager = $(atlasManager)
            if (player.id === uid) {
              // the schema already holds the new value when a listener fires:
              // pass it as is, the reducer copies its fields into a plain object
              const syncAtlasManager = () =>
                dispatch(updateAtlasManager(atlasManager))
              syncAtlasManager()
              const fields = [
                "emera",
                "unlockedNodes",
                "legendaries",
                "symbols"
              ] satisfies NonFunctionPropNames<IAtlasManager>[]
              fields.forEach((field) => {
                $atlasManager.listen(field, syncAtlasManager)
              })
              $atlasManager.unlockedNodes.onChange(() => {
                gameContainer.gameScene?.board?.updateNpcs()
                syncAtlasManager()
              })
              // legendaries can also be mutated in place (resetLegendaries)
              $atlasManager.listen("legendaries", (legendaries) => {
                $(legendaries).onChange(syncAtlasManager)
              })

              $atlasManager.listen("emera", (value, previousValue) => {
                if (value > 0 && value > previousValue) {
                  toast(
                    <div className="toast-emera">
                      <span style={{ verticalAlign: "middle" }}>
                        {value - previousValue}
                      </span>
                      <img
                        className="icon-life"
                        src="/assets/ui/emera.png"
                        alt="💎"
                      />
                    </div>,
                    { containerId: "toast-emera" }
                  )
                }
              })
            }
          })

          $player.listen("loadingProgress", (value) => {
            dispatch(setLoadingProgress({ id: player.id, value: value }))
          })

          $player.listen("map", (newMap) => {
            if (player.id === store.getState().game.playerIdSpectated) {
              const gameScene = getGameScene()
              if (gameScene) {
                gameScene.setMap(newMap)
                const alreadyLoading = gameScene.load.isLoading()
                if (!alreadyLoading) {
                  gameScene.load.reset()
                }
                preloadMusic(gameScene, RegionDetails[newMap].music)
                gameScene.load.once("complete", () =>
                  playMusic(gameScene, RegionDetails[newMap].music)
                )
                if (!alreadyLoading) {
                  gameScene.load.start()
                }
              }
            }
            dispatch(
              changePlayer({ id: player.id, field: "map", value: newMap })
            )
          })

          $player.listen("spectatedPlayerId", (spectatedPlayerId) => {
            if (room?.state?.players) {
              const spectatedPlayer =
                room?.state?.players.get(spectatedPlayerId)
              const isReplay = isReplayRoom(room)
              if (spectatedPlayer && player.id === uid && !isReplay) {
                gameContainer.setPlayer(spectatedPlayer)

                const simulation = room.state.simulations.get(
                  spectatedPlayer.simulationId
                )
                if (simulation) {
                  gameContainer.setSimulation(simulation)
                }
              }

              gameContainer.gameScene?.board?.updateScoutingAvatars()
            }
          })

          const fields = [
            "name",
            "avatar",
            "boardSize",
            "experienceManager",
            "money",
            "history",
            "life",
            "opponentId",
            "opponentName",
            "opponentAvatar",
            "opponentTitle",
            "rank",
            "regionalPokemons",
            "streak",
            "title",
            "eggChance",
            "goldenEggChance",
            "cellBattery",
            "gameStats",
            "scarvesItems",
            "fairyWands",
            "tradeStatus"
          ] satisfies NonFunctionPropNames<IPlayer>[]

          fields.forEach((field) => {
            $player.listen(field, (value) => {
              dispatch(
                changePlayer({ id: player.id, field: field, value: value })
              )
            })
          })

          $player.synergies.onChange(() => {
            dispatch(setSynergies({ id: player.id, value: player.synergies }))
          })

          $player.history.onAdd(() => {
            if (room.state.phase === GamePhaseState.FIGHT)
              updateFinishedFights()
          })

          $player.groundHoles.onChange((value) => {
            if (player.id === store.getState().game.playerIdSpectated) {
              const gameScene = getGameScene()
              if (
                gameScene?.board &&
                room.state.phase === GamePhaseState.PICK
              ) {
                gameScene.board.renderGroundHoles()
              }
            }
          })

          $player.listen("mulch", (value) => {
            dispatch(changePlayer({ id: player.id, field: "mulch", value }))
            getGameScene()?.board?.updateMulchCount()
          })
          $player.listen("mulchCap", (value) => {
            dispatch(changePlayer({ id: player.id, field: "mulchCap", value }))
            getGameScene()?.board?.updateMulchCount()
          })

          $player.listen("tradeCooldown", (value) => {
            const board = getGameScene()?.board
            board?.tradingPlatform?.updateCooldown(value, board.mode)
          })

          $player.listen("tradeStatus", () => {
            const board = getGameScene()?.board
            setTimeout(() => board?.tradingPlatform?.updateTrade(board.mode), 1)
          })

          $player.listen("spindaWheel", (wheel: any) => {
            if (!wheel) return
            setSpindaSpin({
              id: wheel.id,
              rewards: Array.from(wheel.rewards),
              finalAngle: wheel.finalAngle
            })
          })

          $player.wanderers.onAdd((wanderer: Wanderer) => {
            if (
              gameContainer.game &&
              player.id === store.getState().network.uid
            ) {
              const g = getGameScene()
              if (g && g.wandererManager) {
                g.wandererManager.addWanderer(wanderer)
              }
            }
          })
          $player.wanderers.onRemove((wanderer: Wanderer) => {
            if (
              gameContainer.game &&
              player.id === store.getState().network.uid
            ) {
              const g = getGameScene()
              if (g && g.wandererManager) {
                g.wandererManager.removeWanderer(wanderer)
              }
            }
          })
        })

        $state.players.onRemove((player) => {
          if (room.state.phase !== GamePhaseState.FIGHT) updateNextFight()
          dispatch(removePlayer(player))
        })

        $state.spectators.onAdd((uid) => {
          gameContainer.initializeSpectactor(uid)
          dispatch(setSpectatorCount(room.state.spectators.size))
        })

        $state.spectators.onRemove(() => {
          dispatch(setSpectatorCount(room.state.spectators.size))
        })
      }

      bindRoom(room)

      // replay seek re-attach: re-point the GameContainer at a fresh room and restart its scene, keeping Phaser alive
      reattachReplayRoomImpl = (
        newRoom: Room<GameState>,
        spectatedPlayerId?: string
      ) => {
        gameContainer.room = newRoom
        gameContainer.$ = getStateCallbacks(newRoom)
        gameContainer.initializeEvents()
        bindRoom(newRoom)
        // start on the board being watched (carried across the seek) so the rebuild doesn't flash players[0] before setPlayer() re-centres
        gameContainer.game?.scene.start("gameScene", {
          room: newRoom,
          uid: gameContainer.uid,
          spectate: gameContainer.spectate,
          spectatedPlayerId
        })
      }
    }
  }, [
    connected,
    connecting,
    initialized,
    room,
    dispatch,
    client,
    uid,
    spectatedPlayerId,
    connectToGame,
    leave
  ])

  const [colorblindMode] = usePreference("colorblindMode")
  useEffect(() => {
    document.body.classList.toggle("colorblind-mode", colorblindMode)
  }, [colorblindMode])

  return (
    <main id="game-wrapper" onContextMenu={(e) => e.preventDefault()}>
      <div id="game" ref={container}></div>
      {loaded ? (
        <>
          <MainSidebar
            page="game"
            onClickLeave={onClickLeave}
            leaveLabel={
              isReplayRoom(room) ? t("replay.leave_replay") : t("leave_game")
            }
          />
          <GameFinalRank
            rank={finalRank}
            hide={spectateTillTheEnd}
            onClickLeave={() => leave(false)}
            visible={finalRankVisibility === FinalRankVisibility.VISIBLE}
          />
          {spectate ? <GameSpectatePlayerInfo /> : <GameShop />}
          <GameStageInfo />
          <GamePlayers click={(id: string) => playerClick(id)} />
          <GameSynergies />
          <GameChoice />
          <GameDpsMeter />
          <GameAtlas />
          {spindaSpin && (
            <SpindaWheel spin={spindaSpin} onDone={() => setSpindaSpin(null)} />
          )}
          <GameToasts />
          {currentGameEvent === GameEvent.EXPEDITIONS && !spectate && (
            <GameExpeditions />
          )}
        </>
      ) : (
        <GameLoadingScreen connectError={connectError} />
      )}
      <SystemNotifications room={room} />
      <Modal
        show={showSurrenderConfirm}
        header={t("game-surrender-modal-title")}
        body={t("game-surrender-modal-body")}
        onClose={() => setShowSurrenderConfirm(false)}
        footer={
          <>
            <button className="bubbly green" onClick={() => surrender()}>
              {t("yes")}
            </button>
            <button
              className="bubbly red"
              onClick={() => {
                setShowSurrenderConfirm(false)
              }}
            >
              {t("no")}
            </button>
          </>
        }
      ></Modal>
    </main>
  )
}
