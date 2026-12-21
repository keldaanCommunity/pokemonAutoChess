import { useTranslation } from "react-i18next"
import { Tooltip } from "react-tooltip"
import { RarityColor, RarityProbabilityPerLevel } from "../../../../../config"
import { Rarity } from "../../../../../types/enum/Game"
import { useAppSelector } from "../../../hooks"
import { cc } from "../../utils/jsx"
import { Box } from "../box/box"
import "./game-rarity-percentage.css"
import ReactDOM from "react-dom"
import { DEPTH } from "../../../game/depths"

export default function GameRarityPercentage() {
  const { t } = useTranslation()
  const level = useAppSelector((state) => state.game.experienceManager.level)
  const maxLevel = useAppSelector(
    (state) => state.game.experienceManager.maxLevel
  )
  const RarityTiers = [
    Rarity.COMMON,
    Rarity.UNCOMMON,
    Rarity.RARE,
    Rarity.EPIC,
    Rarity.ULTRA
  ]
  return (
    <>
      {ReactDOM.createPortal(
        <Tooltip
          id="detail-game-rarity-percentage"
          className="custom-theme-tooltip"
          place="top-start"
          style={{ zIndex: DEPTH.TOOLTIP_FRONT }}
        >
          <Box tooltip>
            <Box.Header title={t("shop.encounter_rates")}>
              <p className="help">{t("shop.increase_level_hint")}</p>
            </Box.Header>
            <Box.Content>
              <table style={{ width: "100%", textAlign: "center" }}>
                <thead>
                  <tr>
                    <th></th>
                    {RarityTiers.map((rarity, index) => (
                      <th
                        key={rarity}
                        style={{
                          backgroundColor: RarityColor[rarity],
                          color: "white"
                        }}
                      >
                        {t(`rarity.${rarity}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      {t("level")} {level}
                    </td>
                    {RarityTiers.map((rarity, index) => (
                      <td>
                        {Math.round(
                          RarityProbabilityPerLevel[level][index] * 100
                        )}
                        %
                      </td>
                    ))}
                  </tr>
                  {level < maxLevel && (
                    <tr>
                      <td>
                        {t("level")} {level + 1}
                      </td>
                      {RarityTiers.map((rarity, index) => (
                        <td
                          key={`td-rarity-tier-${index}`}
                          className={cc({
                            increasing:
                              RarityProbabilityPerLevel[level + 1][index] >
                              RarityProbabilityPerLevel[level][index],
                            decreasing:
                              RarityProbabilityPerLevel[level + 1][index] <
                              RarityProbabilityPerLevel[level][index]
                          })}
                        >
                          {Math.round(
                            RarityProbabilityPerLevel[level + 1][index] * 100
                          )}
                          %
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </Box.Content>
          </Box>
        </Tooltip>,
        document.body
      )}
      <div
        className="my-box game-rarity-percentage"
        data-tooltip-id="detail-game-rarity-percentage"
      >
        {RarityTiers.map((rarity, index) => {
          return (
            <div key={rarity} style={{ backgroundColor: RarityColor[rarity] }}>
              {Math.ceil(RarityProbabilityPerLevel[level][index] * 100)}%
            </div>
          )
        })}
      </div>
    </>
  )
}
