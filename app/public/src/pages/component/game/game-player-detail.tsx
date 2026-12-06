import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { SynergyTiersThresholds } from "../../../../../config"
import { getDistance } from "../../../../../core/matchmaking"
import { sortSynergies } from "../../../../../models/colyseus-models/synergies"
import type { IPlayer } from "../../../../../types"
import { BattleResult } from "../../../../../types/enum/Game"
import type { Pkm } from "../../../../../types/enum/Pokemon"
import { getAvatarSrc } from "../../../../../utils/avatar"
import { selectConnectedPlayer, useAppSelector } from "../../../hooks"
import { Life } from "../icons/life"
import { Money } from "../icons/money"
import GameNextFight from "./game-next-fight"
import "./game-player-detail.css"

export default function GamePlayerDetail(props: { player: IPlayer }) {
  const { t } = useTranslation()
  const synergyList = useMemo(
    () =>
      sortSynergies(props.player.synergies.toMap())
        .filter(([syn, val]) => val >= SynergyTiersThresholds[syn]?.[0])
        .map(([syn]) => syn),
    [props.player.synergies]
  )

  const connectedPlayer = useAppSelector(selectConnectedPlayer)
  const distance =
    connectedPlayer && props.player.id !== connectedPlayer.id
      ? getDistance(props.player, connectedPlayer, false)
      : null

  const playerName = props.player.isBot
    ? t(`pkm.${props.player.name as Pkm}`)
    : props.player.name

  return (
    <div className="game-player-detail">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: "1em",
          alignItems: "center"
        }}
      >
        <span className="player-name">{playerName}</span>
        <span>
          {t("lvl")} {props.player.experienceManager.level}
        </span>
        <span>
          <Life value={props.player.life} />
        </span>
        <span>
          <Money value={props.player.money} />
        </span>
      </div>
      {props.player.history.length > 0 && (
        <div>
          <span className="game-player-detail-title">
            {t("previous_fights")}
          </span>
          <div className="game-player-detail-history">
            {props.player.history.slice(-5).map((record, i) => {
              return (
                <div
                  key={`${record.name}${i}_game-player-detail`}
                  style={{
                    display: "flex",
                    justifyContent: "space-around",
                    alignItems: "center",
                    flexFlow: "column"
                  }}
                >
                  <img
                    style={{
                      border:
                        record.result === BattleResult.WIN
                          ? "4px solid #4aa52e"
                          : record.result === BattleResult.DRAW
                            ? "4px solid #cc6a28"
                            : "4px solid #8c2022",
                      borderRadius: "12px"
                    }}
                    src={getAvatarSrc(record.avatar)}
                  />
                  <p style={{ fontSize: "80%" }}>
                    {(record.id === "pve"
                      ? t(record.name as `pkm.${Pkm}`)
                      : record.name
                    ).slice(0, 5)}
                  </p>
                </div>
              )
            })}
            <div className="spacer"></div>
            {distance != null && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  alignSelf: "center",
                  gap: "4px"
                }}
              >
                <img
                  src="/assets/ui/time.svg"
                  style={{ width: "16px", height: "16px" }}
                  title={t("rounds_since_last_fight", { count: distance })}
                />
                {distance}
              </div>
            )}
          </div>
        </div>
      )}
      <GameNextFight
        playerId={props.player.id}
        title={
          <span className="game-player-detail-title">{t("next_opponent")}</span>
        }
      />
      {synergyList.length > 0 && (
        <div className="game-player-detail-synergies">
          {synergyList.map((synergy, i) => {
            return (
              <div
                key={`${props.player.name}_${synergy}${i}_game-player-detail`}
                style={{
                  display: "flex",
                  justifyContent: "space-around",
                  alignItems: "center",
                  flexFlow: "column"
                }}
              >
                <img
                  src={`assets/types/${synergy}.svg`}
                  alt={synergy}
                  title={synergy}
                  className="synergy-icon"
                />
              </div>
            )
          })}
        </div>
      )}
      <div
        style={{ display: "flex", justifyContent: "space-between", gap: "1em" }}
      >
        <span>{t("total")}</span>
        <span title={t("game_stats.total_money_earned")}>
          <img
            src="assets/icons/money_total.svg"
            alt="$"
            style={{ width: "24px", height: "24px" }}
          />{" "}
          {props.player.gameStats.totalMoneyEarned}
        </span>
        <span title={t("game_stats.total_player_damage_dealt")}>
          <img
            src="assets/icons/ATK.png"
            alt="✊"
            style={{ width: "24px", height: "24px" }}
          />
          {props.player.gameStats.totalPlayerDamageDealt}
        </span>
        <span title={t("game_stats.total_reroll_count")}>
          <img
            src="assets/ui/refresh.svg"
            alt="↻"
            style={{ width: "24px", height: "24px" }}
          />{" "}
          {props.player.gameStats.rerollCount}
        </span>
      </div>
    </div>
  )
}
