import { useTranslation } from "react-i18next"
import { DEPTH } from "../../../game/depths"
import {
  selectConnectionOrbAvailable,
  selectSpectatedPlayer,
  useAppSelector
} from "../../../hooks"
import { Life } from "../icons/life"
import { Money } from "../icons/money"
import PokemonPortrait from "../pokemon-portrait"
import { GameAdditionalPokemonsIcon } from "./game-additional-pokemons"
import { GameRegionalPokemonsIcon } from "./game-regional-pokemons"
import { GameStreakInfo } from "./game-streak-info"
import "./game-spectate-player-info.css"

export default function GameSpectatePlayerInfo() {
  const { t } = useTranslation()
  const spectatedPlayer = useAppSelector(selectSpectatedPlayer)
  const orbAvailable = useAppSelector(selectConnectionOrbAvailable)
  return (
    spectatedPlayer && (
      <div
        className="game-spectate-player-info my-container"
        style={{
          display: "flex",
          gap: "1em",
          alignItems: "center",
          zIndex: DEPTH.SPECTATE_PLAYER_INFO
        }}
      >
        <GameAdditionalPokemonsIcon />
        <GameRegionalPokemonsIcon />

        <PokemonPortrait avatar={spectatedPlayer.avatar} />
        <span className="player-name">
          {t("spectating", { name: spectatedPlayer.name })}
        </span>
        <div>
          <div
            style={{
              display: "flex",
              gap: "1em",
              alignItems: "center"
            }}
          >
            <span>
              {t("lvl")} {spectatedPlayer.experienceManager.level}
            </span>
            <span>
              <Life value={spectatedPlayer.life} />
            </span>
            <span>
              <Money value={spectatedPlayer.money} />
            </span>
            {(spectatedPlayer.atlasManager.emera > 0 || orbAvailable) && (
              <span>
                <span style={{ verticalAlign: "middle" }}>
                  {spectatedPlayer.atlasManager.emera}
                </span>
                <img
                  className="icon"
                  src="/assets/ui/emera.png"
                  alt={t("atlas.emera")}
                />
              </span>
            )}
            <GameStreakInfo variant="inline" />
          </div>
          <div className="game-spectate-player-stats">
            <span>{t("total")}</span>
            <span title={t("game_stats.total_money_earned")}>
              <img
                src="assets/icons/money_total.svg"
                alt="$"
                style={{ width: "24px", height: "24px" }}
              />{" "}
              {spectatedPlayer.gameStats.totalMoneyEarned}
            </span>
            <span title={t("game_stats.total_player_damage_dealt")}>
              <img
                src="assets/icons/ATK.png"
                alt="✊"
                style={{ width: "24px", height: "24px" }}
              />
              {spectatedPlayer.gameStats.totalPlayerDamageDealt}
            </span>
            <span title={t("game_stats.total_reroll_count")}>
              <img
                src="assets/ui/refresh.svg"
                alt="↻"
                style={{ width: "24px", height: "24px" }}
              />{" "}
              {spectatedPlayer.gameStats.rerollCount}
            </span>
            {orbAvailable && (
              <span title={t("game_stats.atlas_nodes_unlocked")}>
                <img
                  src="assets/ui/connection_orb.png"
                  alt="💎"
                  style={{ width: "24px", height: "24px" }}
                />{" "}
                {spectatedPlayer.gameStats.atlasUnlockedNodes}
              </span>
            )}
          </div>
        </div>
      </div>
    )
  )
}
