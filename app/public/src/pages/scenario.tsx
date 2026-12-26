import firebase from "firebase/compat/app"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"
import { RegionDetails } from "../../../config"
import type GameState from "../../../rooms/states/game-state"
import { DungeonPMDO } from "../../../types/enum/Dungeon"
import { GameMode } from "../../../types/enum/Game"
import type { IDetailledPokemon } from "../../../types/interfaces/IDetailledPokemon"
import { logger } from "../../../utils/logger"
import { authenticateUser, client, joinGame } from "../network"
import TeamBuilder from "./component/bot-builder/team-builder"
import SynergyIcon from "./component/icons/synergy-icon"
import { LocalStoreKeys, localStore } from "./utils/store"
import "./scenario.css"

const SIDES = { blue: "Your team", red: "Opponent" } as const
type Side = keyof typeof SIDES
type Scenario = Record<Side, IDetailledPokemon[]> & {
  maps: Record<Side, DungeonPMDO>
}

const DEFAULT_SCENARIO: Scenario = {
  blue: [],
  red: [],
  maps: { blue: DungeonPMDO.TestDungeon, red: DungeonPMDO.TestDungeon }
}

// dev mode only: build two boards and watch them fight
export default function ScenarioBuilder() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [side, setSide] = useState<Side>("blue")
  const [scenario, setScenario] = useState<Scenario>(() => ({
    ...DEFAULT_SCENARIO, // scenarios saved before regions existed have no maps
    ...localStore.get(LocalStoreKeys.SCENARIO)
  }))
  const regions = Object.values(DungeonPMDO).sort((a, b) =>
    t(`map.${a}`).localeCompare(t(`map.${b}`))
  )
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    authenticateUser().catch(() => navigate("/"))
  }, [])

  function update(changes: Partial<Scenario>) {
    const next = { ...scenario, ...changes }
    setScenario(next)
    localStore.set(LocalStoreKeys.SCENARIO, next)
  }

  async function simulate() {
    setStarting(true)
    try {
      const user = await authenticateUser()
      const idToken = await firebase.auth().currentUser!.getIdToken()
      const player = { elo: 1000, games: 0, isBot: false }
      const game = await client.create<GameState>("game", {
        idToken,
        name: "Scenario",
        ownerName: user.displayName,
        noElo: true,
        gameMode: GameMode.CUSTOM_LOBBY,
        scenario,
        users: {
          [user.uid]: { ...player, uid: user.uid, name: user.displayName },
          "scenario-opponent": {
            ...player,
            uid: "scenario-opponent",
            name: "MAGIKARP", // bot names are translated as Pokémon names
            avatar: "0129/Normal",
            isBot: true
          }
        }
      })
      joinGame(game)
      navigate("/game")
    } catch (e) {
      logger.error(e)
      setError("Could not start the fight, check the server log")
      setStarting(false)
    }
  }

  return (
    <div
      id="scenario-builder"
      style={
        {
          "--region-image": `url("/assets/maps/${scenario.maps[side]}-preview.png")`
        } as React.CSSProperties
      }
    >
      <header>
        <button className="bubbly dark" onClick={() => navigate("/lobby")}>
          Back to lobby
        </button>
        {(Object.keys(SIDES) as Side[]).map((s) => (
          <button
            key={s}
            className={`bubbly ${s === side ? "blue" : "dark"}`}
            aria-pressed={s === side}
            onClick={() => setSide(s)}
          >
            {SIDES[s]} ({scenario[s].length})
          </button>
        ))}
        <button
          className="bubbly green"
          style={{ marginLeft: "auto" }}
          disabled={starting || !scenario.blue.length || !scenario.red.length}
          onClick={simulate}
        >
          Simulate fight
        </button>
      </header>
      <div className="regions">
        {(Object.keys(SIDES) as Side[]).map((s) => (
          <div key={s} className="my-box">
            <label>
              {SIDES[s]} region{" "}
              <select
                value={scenario.maps[s]}
                onChange={(e) => {
                  setSide(s) // show the board on the region just picked
                  update({
                    maps: {
                      ...scenario.maps,
                      [s]: e.target.value as DungeonPMDO
                    }
                  })
                }}
              >
                {regions.map((region) => (
                  <option key={region} value={region}>
                    {t(`map.${region}`)}
                  </option>
                ))}
              </select>
            </label>
            {RegionDetails[scenario.maps[s]].synergies.map((synergy) => (
              <SynergyIcon type={synergy} key={synergy} />
            ))}
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {/* key resets the editor selection when switching sides */}
      <TeamBuilder
        key={side}
        board={scenario[side]}
        updateBoard={(board) => update({ [side]: board })}
      />
    </div>
  )
}
