import {
  getAttackAnimDuration,
  getAttackAnimTicks,
  getAttackDuration,
  POKEMON_ANIM_FPS
} from "../../../core/attack-timings"
import { getPokemonData } from "../../../models/precomputed/precomputed-pokemon-data"
import { AnimationType } from "../../../types/Animation"
import {
  Orientation,
  OrientationFlip,
  PokemonActionState,
  PokemonTint,
  SpriteType
} from "../../../types/enum/Game"
import { Berries, Item } from "../../../types/enum/Item"
import { Passive } from "../../../types/enum/Passive"
import { PkmByIndex, PkmIndex } from "../../../types/enum/Pokemon"
import { logger } from "../../../utils/logger"
import { fpsToDuration } from "../../../utils/number"
import { OrientationArray } from "../../../utils/orientation"
import atlas from "../assets/atlas.json"
import durations from "../assets/pokemons/durations.json"
import {
  DEFAULT_POKEMON_ANIMATION_CONFIG,
  isAnimationOriented,
  PokemonAnimations
} from "./components/pokemon-animations"
import type PokemonSprite from "./components/pokemon-sprite"
import type { DebugScene } from "./scenes/debug-scene"
import type GameScene from "./scenes/game-scene"

const FPS_EFFECTS = 20

export function getPokemonSpriteTint(
  index: string,
  shiny: boolean
): PokemonTint {
  return shiny && !PokemonAnimations[PkmByIndex[index]]?.shinyUnavailable
    ? PokemonTint.SHINY
    : PokemonTint.NORMAL
}

export { isAnimationOriented } from "./components/pokemon-animations"

export default class AnimationManager {
  game: GameScene | DebugScene

  constructor(game: GameScene | DebugScene) {
    this.game = game

    for (const pack in atlas.packs) {
      if (atlas.packs[pack].anims) {
        const doesContainMultipleAnims =
          Object.keys(atlas.packs[pack].anims).length > 1
        for (const anim in atlas.packs[pack].anims) {
          const animConfig = atlas.packs[pack].anims[anim]
          this.createAnimation({
            key: anim,
            atlas: atlas.packs[pack].name,
            prefix: doesContainMultipleAnims ? anim + "/" : "",
            ...animConfig
          })
        }
      }
    }

    this.createMinigameAnimations()
    this.createEnvironmentAnimations()
  }

  createPokemonAnimations(index: string, shiny: PokemonTint) {
    const pkm = PkmByIndex[index]

    if (!pkm && !PokemonAnimations[pkm]) {
      logger.warn(`No animation config declared for ${pkm}`)
      return
    }
    const pokemonData = getPokemonData(pkm)
    const config = {
      ...DEFAULT_POKEMON_ANIMATION_CONFIG,
      ...(PokemonAnimations[pkm] ?? {})
    }

    if (config.shinyUnavailable && shiny === PokemonTint.SHINY) return

    const actions: Set<AnimationType> = new Set([AnimationType.Idle])
    actions.add(config.hurt ?? AnimationType.Hurt)

    if (pokemonData.passive !== Passive.INANIMATE) {
      actions.add(config.walk)
      actions.add(config.sleep)
      actions.add(config.eat)
      actions.add(config.hop)
      actions.add(config.attack)
      actions.add(config.ability)
      actions.add(config.emote)
    }

    //logger.debug(`Init animations: ${index} => ${actions.join(",")}`)

    actions.forEach((action) => {
      const spriteTypes = config.noShadow
        ? [SpriteType.ANIM]
        : [SpriteType.ANIM, SpriteType.SHADOW]
      spriteTypes.forEach((mode) => {
        const directionArray = isAnimationOriented(action, index)
          ? OrientationArray
          : [Orientation.DOWN]
        directionArray.forEach((direction) => {
          const durationArray: number[] =
            durations[`${index}/${shiny}/${action}/${mode}`]
          if (!durationArray && action === AnimationType.Eat) {
            // Very few pokemons have eat animations, so we use sleep animations instead as a fallback
            config.eat = AnimationType.Sleep
            return
          }
          if (durationArray) {
            const frameArray = this.game.anims.generateFrameNames(index, {
              start: 0,
              end: durationArray.length - 1,
              zeroPad: 4,
              prefix: `${shiny}/${action}/${mode}/${direction}/`
            })
            for (let i = 0; i < durationArray.length; i++) {
              if (frameArray[i]) {
                frameArray[i]["duration"] =
                  durationArray[i] * (1000 / POKEMON_ANIM_FPS)
              }
            }
            const shouldLoop = [
              AnimationType.Idle,
              AnimationType.Sleep,
              AnimationType.Eat,
              AnimationType.Hop
            ].includes(action)

            const key = `${index}/${shiny}/${action}/${mode}/${direction}`
            if (!this.game.anims.exists(key)) {
              this.game.anims.create({
                key: `${index}/${shiny}/${action}/${mode}/${direction}`,
                frames: frameArray,
                repeat: shouldLoop ? -1 : 0
              })
            }
          } else {
            logger.warn(
              "duration array missing for",
              `${index}/${shiny}/${action}/${mode}`
            )
          }
        })
      })
    })
  }

  unloadPokemonAnimations(index: string, shiny: PokemonTint) {
    const pkm = PkmByIndex[index]
    const pokemonData = getPokemonData(pkm)
    const config = {
      ...DEFAULT_POKEMON_ANIMATION_CONFIG,
      ...(PokemonAnimations[pkm] ?? {})
    }

    if (config.shinyUnavailable && shiny === PokemonTint.SHINY) return

    const actions: Set<AnimationType> = new Set([AnimationType.Idle])
    actions.add(config.hurt)

    if (pokemonData.passive !== Passive.INANIMATE) {
      actions.add(AnimationType.Walk)
      actions.add(config.sleep)
      actions.add(config.eat)
      actions.add(config.hop)
      actions.add(config.attack)
      actions.add(config.ability)
      actions.add(config.emote)
    }

    //logger.debug(`Remove animations: ${index} => ${actions.join(",")}`)

    actions.forEach((action) => {
      const spriteTypes = config.noShadow
        ? [SpriteType.ANIM]
        : [SpriteType.ANIM, SpriteType.SHADOW]
      spriteTypes.forEach((mode) => {
        const directionArray = isAnimationOriented(action, index)
          ? OrientationArray
          : [Orientation.DOWN]
        directionArray.forEach((direction) => {
          this.game.anims.remove(
            `${index}/${shiny}/${action}/${mode}/${direction}`
          )
        })
      })
    })
  }

  createAnimation({
    key,
    atlas,
    prefix = "",
    frames,
    repeat = 0,
    fps = FPS_EFFECTS,
    yoyo = false
  }: {
    key: string
    atlas?: string
    prefix?: string
    frames: number
    repeat?: number
    fps?: number
    yoyo?: boolean
  }) {
    this.game.anims.create({
      key,
      frames: this.game.anims.generateFrameNames(atlas ?? key, {
        start: 0,
        end: frames - 1,
        zeroPad: 3,
        prefix,
        suffix: ".png"
      }),
      duration: fpsToDuration(fps)(frames),
      repeat,
      yoyo
    })
  }

  createMinigameAnimations() {
    this.game.anims.create({
      key: "portal",
      frames: this.game.anims.generateFrameNames("portal", {
        start: 0,
        end: 7,
        zeroPad: 3
      }),
      duration: 600,
      repeat: -1
    })

    this.game.anims.create({
      key: "open_chest",
      frames: this.game.anims.generateFrameNames("chest", {
        start: 0,
        end: 8,
        zeroPad: 3,
        suffix: ".png"
      }),
      duration: 600,
      repeat: 0
    })

    this.game.anims.create({
      key: "shine",
      frames: this.game.anims.generateFrameNames("shine", {
        start: 0,
        end: 47,
        suffix: ".png"
      }),
      duration: 1000,
      repeat: -1
    })
  }

  createEnvironmentAnimations() {
    Berries.filter((b) => b !== Item.NANAB_BERRY).forEach((berryName) => {
      for (let step = 1; step <= 3; step++) {
        this.game.anims.create({
          key: `${berryName}_TREE_STEP_${step}`,
          frames: this.game.anims.generateFrameNames("berry_trees", {
            start: step * 2 - 1,
            end: step * 2,
            prefix: berryName + "_",
            suffix: ".png"
          }),
          duration: 600,
          repeat: -1
        })
      }
    })

    this.game.anims.create({
      key: `CROP`,
      frames: this.game.anims.generateFrameNames("berry_trees", {
        start: 1,
        end: 2,
        prefix: "CROP_",
        suffix: ".png"
      }),
      duration: 600,
      repeat: -1
    })

    this.game.anims.create({
      key: "loading_pokeball",
      frames: this.game.anims.generateFrameNames("loading_pokeball", {
        frames: [2, 1, 0, 1, 2, 3, 4, 3],
        suffix: ".png"
      }),
      frameRate: 8,
      repeat: -1
    })
  }

  convertPokemonActionStateToAnimationType(
    state: PokemonActionState,
    pkmSprite: PokemonSprite
  ): AnimationType {
    const config = {
      ...DEFAULT_POKEMON_ANIMATION_CONFIG,
      ...(PokemonAnimations[PkmByIndex[pkmSprite.pokemon.index]] ?? {})
    }
    switch (state) {
      case PokemonActionState.HOP:
      case PokemonActionState.FISH:
      case PokemonActionState.BLOSSOM:
      case PokemonActionState.NEST:
        return config.hop
      case PokemonActionState.HURT:
        return config.hurt
      case PokemonActionState.SLEEP:
        return config.sleep
      case PokemonActionState.EAT:
        return config.eat
      case PokemonActionState.WALK:
      case PokemonActionState.COOK:
        return config.walk
      case PokemonActionState.ATTACK:
      case PokemonActionState.TRAINING:
        return config.attack
      case PokemonActionState.EMOTE:
        return config.emote
      case PokemonActionState.ABILITY:
        return config.ability
      case PokemonActionState.IDLE:
      default:
        return config.idle
    }
  }

  animatePokemon(
    pokemonSprite: PokemonSprite,
    action: PokemonActionState,
    flip: boolean,
    loop: boolean = true,
    animConfig: Partial<Phaser.Types.Animations.PlayAnimationConfig> = {}
  ) {
    let animation = this.convertPokemonActionStateToAnimationType(
      action,
      pokemonSprite
    )

    const shouldLock =
      action === PokemonActionState.HOP ||
      action === PokemonActionState.HURT ||
      action === PokemonActionState.EMOTE

    let timeScale = 1
    let repeat = loop ? -1 : 0
    if (action === PokemonActionState.ATTACK) {
      const anims = pokemonSprite.sprite?.anims
      if (pokemonSprite.isPlayingAttackAnimation() && anims?.currentAnim) {
        // The orientation changed during an attack: continue it in the new direction.
        timeScale = getAttackAnimTimeScaleForDuration(
          pokemonSprite.pokemon.index,
          pokemonSprite.attackAnimationDuration
        )
        repeat = 0
        const frame = anims.currentFrame
        animConfig = {
          startFrame: frame ? anims.currentAnim.frames.indexOf(frame) : 0,
          ...animConfig
        }
      } else {
        // Between two attacks (see playAttackAnimation), the Pokémon waits in its idle animation.
        animation = this.convertPokemonActionStateToAnimationType(
          PokemonActionState.IDLE,
          pokemonSprite
        )
      }
    }

    if (
      pokemonSprite.pokemon.passive === Passive.DRUMMER &&
      pokemonSprite.targetY == null &&
      action === PokemonActionState.WALK
    ) {
      animation =
        PokemonAnimations[PkmByIndex[pokemonSprite.pokemon.index]].emote ??
        DEFAULT_POKEMON_ANIMATION_CONFIG.emote // use drumming animation instead of attack
      pokemonSprite.orientation = Orientation.DOWN
    }

    const { index, shiny } = pokemonSprite.pokemon
    if (
      action === PokemonActionState.EAT &&
      this.game.anims.exists(
        `${index}/${getPokemonSpriteTint(index, shiny)}/${animation}/${SpriteType.ANIM}/${Orientation.DOWN}`
      ) === false
    ) {
      // fallback to sleep animation if eat animation doesn't exist
      animation = this.convertPokemonActionStateToAnimationType(
        PokemonActionState.SLEEP,
        pokemonSprite
      )
    }

    try {
      this.play(pokemonSprite, animation, {
        flip,
        lock: shouldLock,
        repeat,
        timeScale,
        animConfig
      })
    } catch (err) {
      logger.warn(
        `Can't play animation ${animation} for ${pokemonSprite?.name}`,
        err
      )
    }

    if (pokemonSprite.troopers) {
      pokemonSprite.troopers.forEach((trooper) => {
        trooper.orientation = pokemonSprite.orientation
        this.animatePokemon(trooper, action, flip, loop, animConfig)
      })
    }

    if (pokemonSprite.pokemon.passive === Passive.ILLUSION) {
      pokemonSprite.sprite.setAlpha(
        pokemonSprite.pokemon.index !== PkmIndex[pokemonSprite.pokemon.name] &&
          pokemonSprite.playerId === this.game.uid
          ? 0.5
          : 1
      )
    }
  }

  /**
   * Plays the attack animation once, for one basic attack. When it ends before the next attack,
   * the Pokémon goes back to its idle animation.
   * @param duration how long the animation plays, in ms: animDuration from getAttackTimings, which
   * accounts for paralysis. Defaults to the duration at the sprite's current speed.
   */
  playAttackAnimation(
    pokemonSprite: PokemonSprite,
    flip: boolean,
    duration = getAttackAnimDuration(
      pokemonSprite.pokemon.index,
      getAttackDuration(pokemonSprite.pokemon.speed)
    )
  ) {
    const { index } = pokemonSprite.pokemon
    const attackId = pokemonSprite.startAttackAnimation(duration)
    try {
      this.play(
        pokemonSprite,
        this.convertPokemonActionStateToAnimationType(
          PokemonActionState.ATTACK,
          pokemonSprite
        ),
        {
          flip,
          repeat: 0,
          timeScale: getAttackAnimTimeScaleForDuration(index, duration)
        }
      )
    } catch (err) {
      logger.warn(`Can't play attack animation for ${pokemonSprite?.name}`, err)
    }
    pokemonSprite.troopers?.forEach((trooper) => {
      trooper.orientation = pokemonSprite.orientation
      this.playAttackAnimation(trooper, flip, duration)
    })
    pokemonSprite.scene?.time.delayedCall(duration, () => {
      // Ended explicitly: the timer runs on the smoothed frame delta, so scene.time.now may not have
      // reached the end yet, and animatePokemon would then continue the attack instead of idling.
      if (
        pokemonSprite.scene &&
        pokemonSprite.endAttackAnimation(attackId) &&
        pokemonSprite.action === PokemonActionState.ATTACK
      ) {
        this.animatePokemon(pokemonSprite, PokemonActionState.ATTACK, flip)
      }
    })
  }

  play(
    pkmSprite: PokemonSprite,
    animation: AnimationType,
    config: {
      flip?: boolean
      repeat?: number
      lock?: boolean
      /** Fixed scale, or one computed from the animation's natural duration in ms. */
      timeScale?: number | ((naturalDuration: number) => number)
      animConfig?: Partial<Phaser.Types.Animations.PlayAnimationConfig>
    } = {}
  ) {
    if (pkmSprite.animationLocked || !pkmSprite.sprite?.anims) return
    if (pkmSprite.sprite.texture.key === "loading_pokeball") {
      // still loading the actual pokemon textures, wait for it to load before playing the animation
      pkmSprite.once("loaded", () => this.play(pkmSprite, animation, config))
      return
    }

    let orientation = config.flip
      ? OrientationFlip[pkmSprite.orientation]
      : pkmSprite.orientation

    if (isAnimationOriented(animation, pkmSprite.pokemon.index) === false) {
      orientation = Orientation.DOWN
    }

    const textureIndex =
      pkmSprite.scene &&
      pkmSprite.scene.textures.exists(pkmSprite.pokemon.index)
        ? pkmSprite.pokemon.index
        : "0000"
    const tint = getPokemonSpriteTint(
      pkmSprite.pokemon.index,
      pkmSprite.pokemon.shiny
    )
    const animKey = `${textureIndex}/${tint}/${animation}/${SpriteType.ANIM}/${orientation}`
    const shadowKey = `${textureIndex}/${tint}/${animation}/${SpriteType.SHADOW}/${orientation}`

    if (
      pkmSprite.sprite.anims.isPlaying &&
      pkmSprite.sprite.anims.currentAnim?.key === animKey &&
      pkmSprite.sprite.anims.repeat === -1 &&
      (config.repeat ?? pkmSprite.sprite.anims.currentAnim.repeat) === -1
    )
      return

    let timeScale: number | undefined
    if (typeof config.timeScale === "function") {
      const anim = this.game.anims.get(animKey)
      const naturalDuration =
        anim?.frames.reduce(
          (total, frame) => total + (frame.duration || anim.msPerFrame),
          0
        ) ?? 0
      timeScale = config.timeScale(naturalDuration)
    } else {
      timeScale = config.timeScale
    }

    pkmSprite.sprite.anims.play({
      key: animKey,
      repeat: config.repeat,
      timeScale,
      ...config.animConfig
    })
    if (pkmSprite.shadow) {
      pkmSprite.shadow.anims.play({
        key: shadowKey,
        repeat: config.repeat,
        timeScale,
        ...config.animConfig
      })
    }
    if (config.lock) {
      pkmSprite.animationLocked = true
    }
  }
}

/** Playback speed that makes the attack animation last getAttackAnimDuration. */
export function getAttackAnimTimeScale(pokemonIndex: string, speed: number) {
  return getAttackAnimTimeScaleForDuration(
    pokemonIndex,
    getAttackAnimDuration(pokemonIndex, getAttackDuration(speed))
  )
}

/** Playback speed that makes the attack animation last `duration` ms. */
export function getAttackAnimTimeScaleForDuration(
  pokemonIndex: string,
  duration: number
) {
  const { t } = getAttackAnimTicks(pokemonIndex)
  const naturalDuration = (t * 1000) / POKEMON_ANIM_FPS
  return duration > 0 ? naturalDuration / duration : 1
}
