import type React from "react"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { AutoSizer } from "react-virtualized-auto-sizer"
import { List, useDynamicRowHeight } from "react-window"
import { InimitableAbilities } from "../../../../../config/game/abilities"
import { PRECOMPUTED_POKEMONS_PER_ABILITY } from "../../../../../models/precomputed/precomputed-ability"
import { getPokemonData } from "../../../../../models/precomputed/precomputed-pokemon-data"
import { Ability } from "../../../../../types/enum/Ability"
import {
  AbilityPerTM,
  type Item,
  TMsBronze,
  TMsSilver
} from "../../../../../types/enum/Item"
import { PkmFamily, PkmIndex } from "../../../../../types/enum/Pokemon"
import { ZMoves } from "../../../../../types/enum/ZMoves"
import { isIn } from "../../../../../utils/array"
import { getPortraitSrc } from "../../../../../utils/avatar"
import { ItemDetailTooltip } from "../../../game/components/item-detail"
import { getDescriptionConfig } from "../../utils/description-config"
import { addIconsToDescription } from "../../utils/descriptions"
import jsxTextContent, { cc } from "../../utils/jsx"
import { GamePokemonDetailTooltip } from "../game/game-pokemon-detail"

const MIN_COL_WIDTH = 320
const ROW_HEIGHT = 200

type AbilityCategoryFilter = "all" | "inimitable" | "zmove" | "tm"

export default function WikiAbility() {
  const { t } = useTranslation()

  const [searchQuery, setSearchQuery] = useState<string>("")
  const [categoryFilter, setCategoryFilter] =
    useState<AbilityCategoryFilter>("all")

  const pokemonsPerAbility = useMemo(
    () =>
      Object.keys(Ability).reduce((o, ability) => {
        o[ability] = PRECOMPUTED_POKEMONS_PER_ABILITY[ability]
          .map((p) => getPokemonData(p))
          .sort((a, b) => {
            if (a.additional !== b.additional)
              return +a.additional - +b.additional
            // sort by PkmFamily
            const familyA = PkmFamily[a.name],
              familyB = PkmFamily[b.name]
            if (familyA !== familyB)
              return PkmIndex[familyA].localeCompare(PkmIndex[familyB])
            return 0
          })
          .sort((a, b) => {
            // then by stars
            const familyA = PkmFamily[a.name],
              familyB = PkmFamily[b.name]
            if (familyA === familyB && a.stars !== b.stars)
              return a.stars - b.stars
            return 0
          })
        return o
      }, {}),
    []
  )

  const tmPerAbility = useMemo<Partial<Record<Ability, Item>>>(
    () =>
      Object.fromEntries(
        Object.entries(AbilityPerTM).map(([tm, ability]) => [ability, tm])
      ),
    []
  )

  const matchesCategoryFilter = (ability: Ability) => {
    switch (categoryFilter) {
      case "inimitable":
        return InimitableAbilities.includes(ability)
      case "zmove":
        return isIn(ZMoves, ability)
      case "tm":
        return ability in tmPerAbility
      default:
        return true
    }
  }

  const filteredAbilities = (Object.keys(Ability) as Ability[])
    .filter((a) => {
      if (a === Ability.DEFAULT) return false
      if (!matchesCategoryFilter(a)) return false
      const trimmedQuery = searchQuery.trim()
      if (!trimmedQuery) return true

      const categoryTags: string[] = []
      if (isIn(ZMoves, a)) {
        categoryTags.push(t("wiki.abilities.zmove"), "zmove", "zmoves")
      }
      if (InimitableAbilities.includes(a)) {
        categoryTags.push(t("inimitable"), "inimitable")
      }
      if (tmPerAbility[a] !== undefined) {
        categoryTags.push(t("tm"), t("tm_short"), "tm", "tms")
      }

      const searchableText = `${jsxTextContent(
        addIconsToDescription(
          `${t(`ability.${a}`)} ${t(`ability_description.${a}`)}`,
          { config: getDescriptionConfig(`ability_description.${a}`) }
        )
      )} ${categoryTags.join(" ")}`.toLowerCase()

      // Split query by word separators (spaces, punctuation, etc.)
      const tokens = trimmedQuery
        .toLowerCase()
        .split(/\W+/)
        .filter((token) => token.length > 0)

      // All tokens must match (AND logic)
      return tokens.every((token) => searchableText.includes(token))
    })
    .sort((a, b) => t(`ability.${a}`).localeCompare(t(`ability.${b}`)))

  const dynamicRowHeight = useDynamicRowHeight({
    defaultRowHeight: ROW_HEIGHT,
    key: `${categoryFilter}-${filteredAbilities.length}`
  })

  return (
    <div id="wiki-ability">
      <div className="actions">
        <select
          value={categoryFilter}
          onChange={(event) =>
            setCategoryFilter(event.target.value as AbilityCategoryFilter)
          }
          aria-label={t("filters.title")}
        >
          <option value="all">{t("all")}</option>
          <option value="zmove">{t("wiki.abilities.zmove")}</option>
          <option value="tm">{t("tm_short")}</option>
          <option value="inimitable">{t("inimitable")}</option>
        </select>
        <input
          type="search"
          placeholder={t("search")}
          onInput={(event) =>
            setSearchQuery((event.target as HTMLInputElement).value)
          }
        />
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <AutoSizer
          renderProp={({ height, width }) => {
            if (height === undefined || width === undefined) return null
            const columnCount = Math.max(1, Math.floor(width / MIN_COL_WIDTH))
            const rowCount = Math.ceil(filteredAbilities.length / columnCount)

            return (
              <List<AbilityRowData>
                key={columnCount}
                style={{ height, width }}
                rowCount={rowCount}
                rowHeight={dynamicRowHeight}
                rowComponent={AbilityRow}
                rowProps={{
                  abilities: filteredAbilities,
                  columnCount,
                  pokemonsPerAbility,
                  tmPerAbility
                }}
              />
            )
          }}
        />
      </div>
      <GamePokemonDetailTooltip origin="wiki" />
      <ItemDetailTooltip />
    </div>
  )
}

type AbilityRowData = {
  abilities: Ability[]
  columnCount: number
  pokemonsPerAbility: Record<string, any[]>
  tmPerAbility: Partial<Record<Ability, Item>>
}

function AbilityRow({
  index,
  style,
  abilities,
  columnCount,
  pokemonsPerAbility,
  tmPerAbility
}: {
  ariaAttributes: object
  index: number
  style: React.CSSProperties
} & AbilityRowData): React.ReactElement | null {
  const startIdx = index * columnCount
  const rowAbilities = abilities.slice(startIdx, startIdx + columnCount)
  const { t } = useTranslation()

  return (
    <div style={{ ...style, paddingBottom: "0.5em" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${columnCount}, 1fr)`,
          gap: "0.5em"
        }}
      >
        {rowAbilities.map((ability) => (
          <div
            key={ability}
            className="my-box"
            style={{ display: "flex", flexDirection: "column", gap: "0.25em" }}
          >
            <h2>{t(`ability.${ability}`)}</h2>
            {(isIn(ZMoves, ability) || isIn(InimitableAbilities, ability)) && (
              <div
                style={{
                  fontSize: "1rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5em"
                }}
              >
                {isIn(ZMoves, ability) && (
                  <span
                    className="description-icon"
                    title={t(`wiki.abilities.zmove_description`)}
                  >
                    <img
                      src={`assets/item/Z_RING.png`}
                      width={40}
                      height={40}
                    />
                    <span className="item-label">
                      {t(`wiki.abilities.zmove`)}
                    </span>
                  </span>
                )}
                {InimitableAbilities.includes(ability) && (
                  <span>{addIconsToDescription("INIMITABLE")}</span>
                )}
              </div>
            )}
            <p>
              {addIconsToDescription(t(`ability_description.${ability}`), {
                config: getDescriptionConfig(`ability_description.${ability}`)
              })}
            </p>
            <div>
              <ul>
                {(pokemonsPerAbility[ability] ?? []).map((p) => (
                  <li key={p.name}>
                    <div
                      className={cc("pokemon-portrait", {
                        additional: p.additional,
                        regional: p.regional
                      })}
                      data-tooltip-id="game-pokemon-detail-tooltip"
                      data-tooltip-content={p.name}
                    >
                      <img src={getPortraitSrc(p.index)} />
                    </div>
                  </li>
                ))}
                {tmPerAbility[ability] && (
                  <li
                    data-tooltip-id="item-detail-tooltip"
                    data-tooltip-content={tmPerAbility[ability]}
                  >
                    <img
                      src={`assets/item/${isIn(TMsBronze, tmPerAbility[ability]) ? "TM_BRONZE" : isIn(TMsSilver, tmPerAbility[ability]) ? "TM" : "TM_GOLD"}.png`}
                      className="item"
                    />
                  </li>
                )}
              </ul>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
