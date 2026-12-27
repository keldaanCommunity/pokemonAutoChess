import type Phaser from "phaser"
import { GameObjects } from "phaser"
import React, { useMemo } from "react"
import ReactDOM from "react-dom/client"
import { useTranslation } from "react-i18next"
import { Tooltip } from "react-tooltip"
import { ItemStats, RarityColor } from "../../../../../config"
import { InimitableAbilities } from "../../../../../config/game/abilities"
import { DishByPkm } from "../../../../../config/game/dishes"
import {
  canMegaEvolve,
  hasMegaEvolution,
  isMegaPokemon
} from "../../../../../core/evolution-logic/mega-evolution"
import { hasSynergy } from "../../../../../core/synergies"
import PokemonFactory from "../../../../../models/pokemon-factory"
import { getPokemonData } from "../../../../../models/precomputed/precomputed-pokemon-data"
import { precomputedPokemons } from "../../../../../models/precomputed/precomputed-pokemons"
import type { Emotion, IPokemon, IPokemonEntity } from "../../../../../types"
import { Ability } from "../../../../../types/enum/Ability"
import { Stat } from "../../../../../types/enum/Game"
import {
  AbilityPerTM,
  Item,
  TMsBronze,
  TMsGold
} from "../../../../../types/enum/Item"
import { Passive } from "../../../../../types/enum/Passive"
import { Pkm, PkmFamily, PkmIndex } from "../../../../../types/enum/Pokemon"
import { Synergy } from "../../../../../types/enum/Synergy"
import { ZMoves } from "../../../../../types/enum/ZMoves"
import { isIn } from "../../../../../utils/array"
import { getPortraitSrc } from "../../../../../utils/avatar"
import { roundToNDigits } from "../../../../../utils/number"
import { schemaValues } from "../../../../../utils/schemas"
import { isEntity } from "../../../game/components/pokemon-sprite"
import { getGameScene } from "../../game"
import { getDescriptionConfig } from "../../utils/description-config"
import { addIconsToDescription } from "../../utils/descriptions"
import { cc } from "../../utils/jsx"
import { useKeyPress } from "../../utils/keyboard"
import { AbilityTooltip } from "../ability/ability-tooltip"
import SynergyIcon from "../icons/synergy-icon"
import PokemonPortrait from "../pokemon-portrait"
import { GameTooltipBar } from "./game-tooltip-bar"
import "./game-pokemon-detail.css"

interface StatInfo {
  stat: Stat
  value: number
  baseValue: number
  formatter?: (value: number) => string
}

export function GamePokemonDetail(props: {
  pokemon: Pkm | IPokemon | IPokemonEntity | null | undefined
  origin:
    | "shop"
    | "proposition"
    | "team"
    | "planner"
    | "battle"
    | "wiki"
    | "patchnotes"
    | "after"
    | "history"
    | "atlas"
  shiny?: boolean
  emotion?: Emotion
  isAlly?: boolean
}) {
  const { t } = useTranslation()
  const ctrlKeyPressed = useKeyPress("Ctrl")
  const pokemon = useMemo<IPokemon | IPokemonEntity | null>(() => {
    if (!props.pokemon) {
      return null
    }
    if (typeof props.pokemon === "string") {
      const pokemon = PokemonFactory.createPokemonFromName(props.pokemon)
      pokemon.pp = pokemon.maxPP
      return pokemon
    }
    return props.pokemon
  }, [props.pokemon])

  const pokemonStats = useMemo(() => {
    if (!pokemon) {
      return []
    }

    const baseStats = PokemonFactory.createPokemonFromName(pokemon.name)
    const stats: StatInfo[] = [
      { stat: Stat.DEF, value: pokemon.def, baseValue: baseStats.def },
      { stat: Stat.ATK, value: pokemon.atk, baseValue: baseStats.atk },
      {
        stat: Stat.CRIT_CHANCE,
        value: pokemon.critChance,
        baseValue: baseStats.critChance,
        formatter: (value: number) => `${value}%`
      },
      { stat: Stat.AP, value: pokemon.ap, baseValue: baseStats.ap },
      { stat: Stat.RANGE, value: pokemon.range, baseValue: baseStats.range },
      {
        stat: Stat.SPE_DEF,
        value: pokemon.speDef,
        baseValue: baseStats.speDef
      },
      { stat: Stat.SPEED, value: pokemon.speed, baseValue: baseStats.speed },
      {
        stat: Stat.CRIT_POWER,
        value: pokemon.critPower,
        baseValue: baseStats.critPower,
        formatter: (value: number) => `x${roundToNDigits(value, 1)}`
      },
      { stat: Stat.LUCK, value: pokemon.luck, baseValue: baseStats.luck }
    ]
    return stats.map((s) => {
      if (props.origin === "team") {
        // count item stats as well
        s.value = schemaValues(pokemon.items).reduce((acc, item) => {
          let itemStatBonus = ItemStats[item]?.[s.stat] ?? 0
          if (
            pokemon.items.has(Item.BIG_EATER_BELT) &&
            itemStatBonus > 0 &&
            s.stat !== Stat.PP
          ) {
            itemStatBonus = Math.floor(itemStatBonus * 1.25)
          }
          if (s.stat === Stat.CRIT_POWER && itemStatBonus > 0) {
            itemStatBonus = itemStatBonus / 100
          }
          return acc + itemStatBonus
        }, s.value)
      }
      return s
    })
  }, [
    pokemon?.name,
    pokemon?.items,
    pokemon?.def,
    pokemon?.atk,
    pokemon?.critChance,
    pokemon?.ap,
    pokemon?.range,
    pokemon?.speDef,
    pokemon?.speed,
    pokemon?.critPower,
    pokemon?.luck,
    props.origin
  ])

  const isInFight = isEntity(props.pokemon)

  const getStatWithItemBonus = (stat: Stat): number | undefined => {
    return pokemonStats.find((s) => s.stat === stat)?.value
  }

  let dish = pokemon ? DishByPkm[pokemon.name] : undefined
  if (pokemon && !dish && hasSynergy(pokemon, Synergy.GOURMET)) {
    if (pokemon.items.has(Item.COOKING_POT)) {
      dish = Item.HEARTY_STEW
    } else if (pokemon.types.has(Synergy.STELLAR)) {
      dish = Item.RAINBOW_BEAN
    } else if (dish !== null) {
      dish = Item.SANDWICH
    }
  }

  const hp = useMemo(() => {
    if (!pokemon) return undefined
    if (props.origin === "battle") return pokemon.hp
    if (props.origin === "team") {
      return schemaValues(pokemon.items).reduce(
        (acc, item) => acc + (ItemStats[item]?.[Stat.HP] ?? 0),
        pokemon.hp
      )
    }

    return undefined // only show max HP in shop/planner/wiki
  }, [pokemon?.hp, pokemon?.items, props.origin])

  const pp = useMemo(() => {
    if (!pokemon) return undefined
    if (props.origin === "battle") return pokemon.pp
    if (props.origin === "team") {
      return schemaValues(pokemon.items).reduce(
        (acc, item) => acc + (ItemStats[item]?.[Stat.PP] ?? 0),
        pokemon.pp
      )
    }
    return undefined // only show max PP in shop/planner/wiki
  }, [pokemon?.pp, pokemon?.items, props.origin])

  const shield = useMemo(() => {
    if (!pokemon) return undefined
    if (props.origin === "battle") return pokemon.shield
    if (props.origin === "team") {
      return schemaValues(pokemon.items).reduce(
        (acc, item) => acc + (ItemStats[item]?.[Stat.SHIELD] ?? 0),
        0
      )
    }
    return undefined
  }, [pokemon?.items, props.origin, pokemon?.shield])

  let name = pokemon ? t(`pkm.${pokemon.name}`) : ""
  if (
    pokemon?.name === Pkm.GLISCOR &&
    getGameScene()?.spectatedPlayerId === "rruvEEcT4WXSN549WufnfBVdwQe2"
  )
    name = "Io" // secret santa
  if (
    pokemon &&
    pokemon.index === PkmIndex[Pkm.SUBSTITUTE] &&
    "evolution" in pokemon &&
    pokemon.evolution != null &&
    pokemon.evolution != Pkm.DEFAULT
  ) {
    name += ` (${t(`pkm.${pokemon.evolution}`)})` // indicate the original pokemon for Dojo substitute
  }

  const tmIcon = useMemo(() => {
    if (!pokemon || pokemon.tm === Ability.DEFAULT) return null
    let icon = "assets/item/TM.png"
    if (
      pokemon.tm === Ability.SKILL_SWAP &&
      pokemon.skill !== Ability.SKILL_SWAP
    ) {
      icon = "assets/ui/SKILL_SWAP.png"
    } else if (TMsBronze.some((x) => AbilityPerTM[x] === pokemon.tm)) {
      icon = "assets/item/TM_BRONZE.png"
    } else if (TMsGold.some((x) => AbilityPerTM[x] === pokemon.tm)) {
      icon = "assets/item/TM_GOLD.png"
    }
    return (
      <img
        src={icon}
        className="game-pokemon-detail-ability-icon"
        alt={t("tm")}
        title={t("wiki.abilities.learned_ability_description")}
      />
    )
  }, [pokemon?.tm, pokemon?.skill])

  const inimitableIcon = useMemo(() => {
    if (!pokemon) return null
    const skill = pokemon.tm !== Ability.DEFAULT ? pokemon.tm : pokemon.skill
    return InimitableAbilities.includes(skill) ? (
      <img
        src="assets/ui/inimitable.svg"
        className="game-pokemon-detail-ability-icon"
        alt={t("inimitable")}
        title={t("technical_terms_definitions.INIMITABLE")}
      />
    ) : null
  }, [pokemon?.tm, pokemon?.skill])

  const zmoveIcon = useMemo(() => {
    if (!pokemon) return null
    return isIn(ZMoves, pokemon.skill) ? (
      <img
        src="assets/item/Z_RING.png"
        className="game-pokemon-detail-ability-icon"
        alt={t("wiki.abilities.zmove")}
        title={t("wiki.abilities.zmove_description")}
      />
    ) : null
  }, [pokemon?.skill])

  if (!pokemon) {
    return null
  }

  const stars =
    pokemon.stars + (pokemon.items.has(Item.STAR_PIECE) && !isInFight ? 1 : 0)
  const passivePath = `passive_description.${pokemon.passive}` as const

  const pokemonData = getPokemonData(pokemon.name)
  const { stages, regional } = pokemonData
  const mega = isMegaPokemon(pokemon.name)

  return (
    <div className="game-pokemon-detail">
      <div className="game-pokemon-detail-portrait-wrap">
        <PokemonPortrait
          className="game-pokemon-detail-portrait"
          style={{ borderColor: RarityColor[pokemon.rarity] }}
          portrait={{
            index: pokemon.index,
            shiny: props.shiny ?? pokemon.shiny,
            emotion: props.emotion ?? pokemon.emotion
          }}
        />
        {mega && (
          <img
            src="assets/ui/mega.png"
            alt=""
            className="game-pokemon-detail-mega-icon"
          />
        )}
        {regional && (
          <img
            src="assets/ui/pinpoint.svg"
            alt=""
            className="game-pokemon-detail-regional-icon"
          />
        )}
      </div>
      {pokemon.index === PkmIndex[Pkm.EGG] &&
        "evolution" in pokemon &&
        pokemon.evolution != null && (
          <img
            className="game-pokemon-detail-portrait-hint"
            src={getPortraitSrc(
              PkmIndex[
                pokemon.evolution === Pkm.DEFAULT
                  ? Pkm.SCORBUNNY
                  : pokemon.evolution
              ]
            )}
          />
        )}
      <div className="game-pokemon-detail-entry">
        <p className="game-pokemon-detail-entry-name">{name}</p>
        <p
          className="game-pokemon-detail-entry-rarity"
          style={{ color: RarityColor[pokemon.rarity] }}
        >
          {t(`rarity.${pokemon.rarity}`)}
        </p>
        <p className="game-pokemon-detail-entry-tier">
          <PokemonStars stars={stars} stages={stages} pokemon={pokemon.name} />
        </p>
      </div>
      <div className="game-pokemon-detail-icons">
        <div className="game-pokemon-detail-types">
          {Array.from(pokemon.types.values()).map((type) => (
            <SynergyIcon type={type} key={type} />
          ))}
        </div>
        {canMegaEvolve(pokemonData) && (
          <div className="game-pokemon-detail-mega-evolution">
            <img src="/assets/item/MEGA_STONE.png" alt="MEGA" height="24" />
          </div>
        )}
      </div>
      <div className="game-pokemon-detail-bars">
        <GameTooltipBar
          type={props.isAlly === false ? "HP_ENEMY" : "HP_ALLY"}
          value={hp}
          extraValue={shield}
          maxValue={props.origin === "team" ? hp! : pokemon.maxHP}
          graduationStep={10}
        />
        {pokemon.maxPP > 0 && (
          <GameTooltipBar type="PP" value={pp} maxValue={pokemon.maxPP} />
        )}
      </div>
      <div className="game-pokemon-detail-stats">
        {pokemonStats.map(({ stat, value, baseValue, formatter }) => (
          <div
            key={stat}
            className={"game-pokemon-detail-stat-" + stat.toLowerCase()}
          >
            <img
              src={`assets/icons/${stat}.png`}
              alt={stat}
              title={`${t(`stat.${stat}`)}${value !== baseValue ? ` (${baseValue} ${value > baseValue ? "+" : "-"} ${value - baseValue})` : ""}`}
            />
            <span
              className={cc({
                buffed: value > baseValue,
                nerfed: value < baseValue
              })}
            >
              {formatter ? formatter(value) : value}
            </span>
          </div>
        ))}
      </div>
      {pokemon.passive !== Passive.NONE && (
        <div className="game-pokemon-detail-passive">
          <p>
            {addIconsToDescription(
              t(passivePath, {
                stacks: pokemon.stacks
              }),
              {
                ap: pokemon.ap,
                luck: pokemon.luck,
                stars,
                stages,
                showAbilityTiers: props.origin === "wiki",
                config: getDescriptionConfig(passivePath)
              }
            )}
          </p>
          {pokemon.stacksRequired > 0 && (
            <div className="game-pokemon-detail-passive-bar">
              <GameTooltipBar
                type="XP"
                value={pokemon.stacks}
                maxValue={pokemon.stacksRequired!}
                graduationStep={1}
              />
            </div>
          )}
        </div>
      )}
      {dish && (
        <div className="game-pokemon-detail-dish">
          <div className="game-pokemon-detail-dish-name">
            <img src="assets/ui/dish.svg" className="dish-icon" />
            <i>{t("signature_dish")}:</i> {t(`item.${dish}`)}
          </div>
          <img
            src={`assets/item/${dish}.png`}
            className="game-pokemon-detail-dish-icon"
            alt={dish}
            title={t(`item.${dish}`)}
          />
          <p>{addIconsToDescription(t(`item_description.${dish}`))}</p>
        </div>
      )}

      {pokemon.skill !== Ability.DEFAULT && (
        <div className="game-pokemon-detail-ult">
          <div className="ability-name">
            <span>{t(`ability.${pokemon.skill}`)}</span>
            {tmIcon}
            {zmoveIcon}
            {inimitableIcon}
          </div>
          <div>
            <AbilityTooltip
              ability={pokemon.skill}
              stats={{
                ap: getStatWithItemBonus(Stat.AP) ?? pokemon.ap,
                luck: getStatWithItemBonus(Stat.LUCK) ?? pokemon.luck,
                stars,
                stages,
                showAbilityTiers:
                  props.origin === "wiki" ||
                  props.origin === "planner" ||
                  ctrlKeyPressed
              }}
              key={pokemon.id}
            />
          </div>
        </div>
      )}
    </div>
  )
}

export class GamePokemonDetailDOMWrapper extends GameObjects.DOMElement {
  dom: HTMLDivElement
  private root: ReactDOM.Root
  private pokemon: Pkm | IPokemon | IPokemonEntity
  private shiny?: boolean
  private emotion?: Emotion
  private origin: "shop" | "team" | "planner" | "battle" | "wiki"
  isAlly: boolean

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    pokemon: Pkm | IPokemon | IPokemonEntity,
    origin: "shop" | "team" | "planner" | "battle" | "wiki",
    isAlly: boolean = true,
    shiny?: boolean,
    emotion?: Emotion
  ) {
    super(scene, x, y)
    this.dom = document.createElement("div")
    this.dom.className = "my-container game-pokemon-detail-tooltip"
    this.setElement(this.dom)
    this.root = ReactDOM.createRoot(this.dom)
    this.pokemon = pokemon
    this.shiny = shiny
    this.emotion = emotion
    this.origin = origin
    this.isAlly = isAlly
    this.render()
  }

  private render() {
    this.root.render(
      <GamePokemonDetail
        pokemon={this.pokemon}
        shiny={this.shiny}
        emotion={this.emotion}
        origin={this.origin}
        isAlly={this.isAlly}
      />
    )
  }

  public updatePokemon(
    pokemon: Pkm | IPokemon | IPokemonEntity,
    shiny?: boolean,
    emotion?: Emotion
  ) {
    this.pokemon = pokemon
    if (shiny !== undefined) this.shiny = shiny
    if (emotion !== undefined) this.emotion = emotion
    this.render()
  }

  public destroy() {
    this.root.unmount()
    super.destroy()
  }
}

export function GamePokemonDetailTooltip(props: {
  origin: "wiki" | "patchnotes" | "after" | "planner" | "history"
  isOpen?: boolean
}) {
  return (
    <Tooltip
      id="game-pokemon-detail-tooltip"
      className="custom-theme-tooltip game-pokemon-detail-tooltip"
      render={({ content }) => (
        <GamePokemonDetail pokemon={content as Pkm} origin={props.origin} />
      )}
      float
      isOpen={props.isOpen}
    />
  )
}

export function PokemonStars(props: {
  stars: number
  stages: number
  pokemon: Pkm
}) {
  const { stars, stages, pokemon } = props
  const emptyStars = stages - stars

  const hasMega = hasMegaEvolution(pokemon)
  const familyMembers = [...precomputedPokemons].filter(
    (p) =>
      PkmFamily[p.name] === PkmFamily[pokemon] && p.skill !== Ability.DEFAULT
  )
  const finalEvolutions = familyMembers.filter((p) => p.stars === stages)
  const hasNonMegaFinalEvolution = finalEvolutions.some(
    (p) => !isMegaPokemon(p.name)
  )

  return (
    <>
      {Array.from({ length: stars }, (_, index) => (
        <img key={"star-" + index} src="assets/ui/star.svg" height="16"></img>
      ))}
      {Array.from({ length: emptyStars }, (_, index) => (
        <React.Fragment key={index}>
          {(index < emptyStars - 1 || hasNonMegaFinalEvolution) && (
            <img
              key={"star-empty-" + index}
              src="assets/ui/star_empty.svg"
              height="16"
            ></img>
          )}
          {index === emptyStars - 1 && hasMega && (
            <img
              key="mega-star"
              src={`assets/ui/mega-star.png`}
              height="16"
            ></img>
          )}
        </React.Fragment>
      ))}
    </>
  )
}
