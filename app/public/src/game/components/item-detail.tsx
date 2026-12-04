import type Phaser from "phaser"
import { GameObjects } from "phaser"
import React, { useMemo } from "react"
import ReactDOM from "react-dom/client"
import { useTranslation } from "react-i18next"
import { Tooltip } from "react-tooltip"
import { ItemStats } from "../../../../config"
import { Stat } from "../../../../types/enum/Game"
import {
  AbsorbedItems,
  AtlasItems,
  ConsumableItems,
  FossilStones,
  Gifts,
  Item,
  ItemComponents,
  ItemComponentsSingleFossil,
  ItemRecipe,
  RemovableItems,
  UnholdableItems
} from "../../../../types/enum/Item"
import { isIn } from "../../../../utils/array"
import { entries } from "../../../../utils/object"
import { getDescriptionConfig } from "../../pages/utils/description-config"
import { addIconsToDescription } from "../../pages/utils/descriptions"
import "./item-detail.css"

export function ItemDetailTooltipContent({
  item,
  showItemCombinationsTooltip = true
}: {
  item: Item
  showItemCombinationsTooltip?: boolean
}) {
  const { t } = useTranslation()
  const recipes = useMemo(() => {
    const _item = isIn(FossilStones, item) ? Item.FOSSIL_STONE : item
    return ItemComponentsSingleFossil.map((c) =>
      entries(ItemRecipe).find(
        ([, recipe]) =>
          recipe != null &&
          ((recipe[0] === _item && recipe[1] === c) ||
            (recipe[1] === _item && recipe[0] === c))
      )
    ).filter<[Item, Item[]]>((r): r is [Item, Item[]] => r != null)
  }, [item])

  const formatStat = (stat: Stat, value: number) => {
    let output = value.toString()
    if ([Stat.CRIT_CHANCE, Stat.CRIT_POWER].includes(stat)) {
      output += "%"
    }
    if (value >= 0) {
      output = "+" + output
    }
    return output
  }

  const itemCategoryLabel = useMemo(() => {
    const categories: string[] = []
    if (isIn(Gifts, item)) categories.push(t("gift"))
    if (isIn(AtlasItems, item)) categories.push(t("atlas.atlas"))
    if (ConsumableItems.includes(item)) categories.push(t("consumable_item"))
    if (isIn(UnholdableItems, item)) categories.push(t("unholdable_item"))
    if (isIn(RemovableItems, item)) categories.push(t("removable_item"))
    if (isIn(AbsorbedItems, item)) categories.push(t("absorbed_item"))
    if (isIn(ItemComponents, item)) categories.push(t("item_component"))
    return categories.join(" - ")
  }, [item, t])

  if (isIn(Object.values(Item), item) === false) return null

  const descriptionPath = `item_description.${item}` as const
  const config = getDescriptionConfig(descriptionPath)

  return (
    <div className="game-item-detail">
      <img
        className="game-item-detail-icon"
        src={`assets/item/${item}.png`}
        alt={t(`item.${item}`)}
      />
      <div className="game-item-detail-name">
        {ItemRecipe[item] && (
          <div className="game-item-recipe">
            {ItemRecipe[item]?.map((item, i) => (
              <React.Fragment key={`component_${i}_${item}`}>
                <img
                  className="game-item-detail-icon"
                  src={`assets/item/${item}.png`}
                  alt={t(`item.${item}`)}
                  key={item}
                />
                {i === 0 && " + "}
              </React.Fragment>
            ))}
          </div>
        )}
        {t(`item.${item}`)}
      </div>
      <div className="game-item-detail-stats">
        {itemCategoryLabel && <i>{itemCategoryLabel}</i>}
        {entries(ItemStats[item] ?? {}).map(([stat, value]) => (
          <div key={stat}>
            <img
              src={`assets/icons/${stat}.png`}
              alt={stat}
              title={t(`stat.${stat}`)}
            />
            <span>{formatStat(stat as Stat, value ?? 0)}</span>
          </div>
        ))}
      </div>
      <p className="game-item-detail-description">
        {addIconsToDescription(t(descriptionPath), { config })}
      </p>
      {recipes.length > 0 && showItemCombinationsTooltip && (
        <div className="game-item-detail-combinations">
          {recipes.map(([result, recipe]) => {
            const _item = isIn(FossilStones, item) ? Item.FOSSIL_STONE : item
            const otherComponent = recipe[0] === _item ? recipe[1] : recipe[0]
            return (
              <div className="game-item-detail-combination" key={result}>
                <p>+</p>
                <img
                  src={`assets/item/${otherComponent}.png`}
                  alt={t(`item.${otherComponent}`)}
                  data-tooltip-id="item-detail-recipes-tooltip"
                  data-tooltip-content={otherComponent}
                  data-tooltip-place="right"
                />
                <p>=</p>
                <img
                  src={`assets/item/${result}.png`}
                  alt={t(`item.${result}`)}
                  data-tooltip-id="item-detail-recipes-tooltip"
                  data-tooltip-content={result}
                />
              </div>
            )
          })}
        </div>
      )}
      {showItemCombinationsTooltip && (
        <Tooltip
          id="item-detail-recipes-tooltip"
          className="custom-theme-tooltip item-detail-tooltip"
          render={({ content }) => (
            <ItemDetailTooltipContent
              item={content as Item}
              showItemCombinationsTooltip={false}
            />
          )}
        />
      )}
    </div>
  )
}

export function ItemDetailTooltip() {
  return (
    <Tooltip
      id="item-detail-tooltip"
      className="custom-theme-tooltip item-detail-tooltip"
      render={({ content }) => (
        <ItemDetailTooltipContent item={content as Item} />
      )}
    />
  )
}

export default class ItemDetail extends GameObjects.DOMElement {
  dom: HTMLDivElement
  constructor(scene: Phaser.Scene, x: number, y: number, name: Item) {
    super(scene, x, y)
    this.dom = document.createElement("div")
    this.dom.className = "my-container item-detail-tooltip"
    this.setElement(this.dom)
    const root = ReactDOM.createRoot(this.dom)
    root.render(<ItemDetailTooltipContent item={name} />)
  }
}
