import { SetSchema } from "@colyseus/schema"
import Phaser, { GameObjects } from "phaser"
import type MoveTo from "phaser4-rex-plugins/plugins/moveto"
import type MoveToPlugin from "phaser4-rex-plugins/plugins/moveto-plugin"
import pkg from "../../../../../package.json"
import {
  CELL_HEIGHT,
  CELL_VISUAL_HEIGHT,
  CELL_VISUAL_WIDTH,
  CELL_WIDTH,
  getRegionTint,
  ItemStats
} from "../../../../config"
import {
  getAbilityAnimTimeScale,
  getAttackSpeed
} from "../../../../config/game/ability-animation-speed"
import {
  SYNERGY_COLORS,
  SynergyTiersThresholds
} from "../../../../config/game/synergies"
import {
  FLOWER_POTS_POSITIONS_BLUE,
  FLOWER_POTS_POSITIONS_RED,
  FlowerMonByPot
} from "../../../../core/flower-pots"
import PokemonFactory from "../../../../models/pokemon-factory"
import { getPokemonData } from "../../../../models/precomputed/precomputed-pokemon-data"
import {
  FlowerPots,
  type IPokemon,
  type IPokemonEntity
} from "../../../../types"
import {
  type AbilityAnimationArgs,
  AnimationType,
  type AutoAttackProjectile
} from "../../../../types/Animation"
import { Ability } from "../../../../types/enum/Ability"
import { EffectEnum } from "../../../../types/enum/Effect"
import {
  Orientation,
  OrientationFlip,
  PokemonActionState,
  PokemonTint,
  Stat,
  Team
} from "../../../../types/enum/Game"
import { Item } from "../../../../types/enum/Item"
import { Passive } from "../../../../types/enum/Passive"
import { Pkm, PkmByIndex } from "../../../../types/enum/Pokemon"
import { Synergy } from "../../../../types/enum/Synergy"
import { min } from "../../../../utils/number"
import {
  OrientationArray,
  OrientationVector
} from "../../../../utils/orientation"
import { randomBetween } from "../../../../utils/random"
import { schemaValues } from "../../../../utils/schemas"
import { GamePokemonDetailDOMWrapper } from "../../pages/component/game/game-pokemon-detail"
import {
  transformBoardCoordinates,
  transformEntityCoordinates
} from "../../pages/utils/utils"
import { preference } from "../../preferences"
import { getPokemonSpriteTint } from "../animation-manager"
import {
  bodyReferenceDirection,
  getSpriteBodyOffsetDisplacement
} from "../body-offset-displacement"
import { DEPTH, pokemonDepthAtY } from "../depths"
import { getMeleeContactGap, getMeleeLungeOffset } from "../melee-lunge"
import { type BodyPoint, getPokemonBodyOffset } from "../pokemon-body-offsets"
import { isReplayRoom } from "../replay-room-id"
import type { DebugScene } from "../scenes/debug-scene"
import type GameScene from "../scenes/game-scene"
import {
  addAbilitySprite,
  displayAbility,
  displayBoost
} from "./abilities-animations"
import { drawFourPointStar, getShadowLocalCenter } from "./animations/helpers"
import {
  autoAttackProjectileFliesStraight,
  autoAttackProjectileTravelsUnderground,
  createAutoAttackProjectile,
  getAutoAttackArtScale,
  getAutoAttackProjectileOrigin,
  getAutoAttackProjectileTelekinesis,
  getAutoAttackProjectileWobble
} from "./auto-attack-projectiles"
import {
  getAutoAttackLaunchPoint,
  HomingProjectileFlight,
  type WorldRect
} from "./auto-attack-projectiles/trajectory"
import DraggableObject from "./draggable-object"
import { EmoteBubble } from "./emote-bubble"
import type { GameDialog } from "./game-dialog"
import ItemsContainer from "./items-container"
import Lifebar from "./life-bar"
import {
  DEFAULT_POKEMON_ANIMATION_CONFIG,
  isAnimationOriented,
  PokemonAnimations
} from "./pokemon-animations"

const spriteCountPerPokemon = new Map<string, number>()
const STELLAR_PARTICLE_TEXTURE = "stellar-star-particle"
const POKEMON_SHADOW_Y_OFFSET = 5
const MELEE_LUNGE_IMPACT_HOLD = 40
/** How long before a projectile's arrival its damage event may come and still be its hit. */
const PROJECTILE_DAMAGE_MATCH_WINDOW = 400
/** How long an arrived projectile waits for its damage before it counts as dodged and draws nothing. */
const PROJECTILE_DAMAGE_GRACE = 150
/** Physical, special and true damage of one attack come in the same tick: they share one projectile. */
const SAME_ATTACK_DAMAGE_WINDOW = 30
const HIT_FLASH_DURATION = 50
// A light touch: at 0.55 the whole sprite read as blown out, which competed with the impact art.
const HIT_FLASH_ALPHA = 0.3
// Shared scratch matrices: getBodyWorldCenter runs every frame for each homing projectile.
const bodyWorldMatrix = new Phaser.GameObjects.Components.TransformMatrix()
const bodyParentMatrix = new Phaser.GameObjects.Components.TransformMatrix()
const scratchPoint = { x: 0, y: 0 }
const animationTypes = new Map<string, AnimationType>(
  Object.values(AnimationType).map((type) => [type, type])
)

/**
 * A counter tween has no target, so killTweensOf(projectile) and the target-destroyed check of Phaser
 * never reach it: bind it to the projectile so destroying the projectile (end of fight) stops the flight
 * and no callback runs on a destroyed object.
 */
function addProjectileFlightTween(
  scene: Phaser.Scene,
  projectile: GameObjects.GameObject,
  config: {
    duration: number
    delay: number
    onStart: () => void
    onUpdate: (progress: number) => void
    onComplete: () => void
    onStop: (projectileDestroyed: boolean) => void
  }
) {
  let projectileDestroyed = false
  const tween = scene.tweens.addCounter({
    from: 0,
    to: 1,
    ease: "Linear",
    duration: config.duration,
    delay: config.delay,
    onStart: () => {
      if (!projectileDestroyed) config.onStart()
    },
    onUpdate: (counter) => {
      if (!projectileDestroyed) config.onUpdate(counter.getValue() ?? 0)
    },
    onComplete: () => {
      if (!projectileDestroyed) config.onComplete()
    },
    onStop: () => config.onStop(projectileDestroyed)
  })
  projectile.once(Phaser.GameObjects.Events.DESTROY, () => {
    projectileDestroyed = true
    tween.stop()
  })
  return tween
}

export type IncomingProjectile = {
  /** Missing only when matching damage from an old replay, which carries no attacker id. */
  attackerId: string
  attackerIndex: string
  arrivesAt: number
  damagedAt?: number
  dodged?: boolean
  onDamage?: () => void
}

/**
 * Draws the hit when the projectile's damage came, nothing when it never does (dodge, protect, a dead target).
 * Damage usually comes a little before the arrival; a late one gets PROJECTILE_DAMAGE_GRACE ms.
 */
function resolveProjectileArrival(
  scene: Phaser.Scene,
  incoming: IncomingProjectile | undefined,
  onHit: () => void,
  onMiss: () => void
) {
  if (!incoming || incoming.damagedAt !== undefined) {
    onHit()
    return
  }
  const graceTimer = scene.time.delayedCall(PROJECTILE_DAMAGE_GRACE, () => {
    incoming.onDamage = undefined
    incoming.dodged = true
    onMiss()
  })
  incoming.onDamage = () => {
    incoming.onDamage = undefined
    graceTimer.remove()
    onHit()
  }
}

/** The projectile draws its own impact: confirm it with a white flash on the target. */
function showProjectileImpact(
  scene: GameScene | DebugScene,
  target: PokemonSprite | undefined
) {
  if (!scene.sys?.isActive()) return
  if (target?.active) target.flashHit()
}

export function resetSpriteCounts() {
  spriteCountPerPokemon.clear()
  for (const index in lazyLoadingRequests) delete lazyLoadingRequests[index]
}

const isGameScene = (scene: Phaser.Scene): scene is GameScene =>
  "lastPokemonDetail" in scene

function generateStellarParticleTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(STELLAR_PARTICLE_TEXTURE)) return
  const graphics = scene.make.graphics()
  drawFourPointStar(graphics, 8, 8, 7, 0xffffff, 1)
  graphics.generateTexture(STELLAR_PARTICLE_TEXTURE, 16, 16)
  graphics.destroy()
}

/** Base ATK per species, read once: the precomputed data has no ATK. */
const baseAtkCache = new Map<Pkm, number>()
function getBaseAtk(name: Pkm) {
  let atk = baseAtkCache.get(name)
  if (atk === undefined) {
    atk = PokemonFactory.createPokemonFromName(name).atk
    baseAtkCache.set(name, atk)
  }
  return atk
}

export default class PokemonSprite extends DraggableObject {
  scene: GameScene | DebugScene
  evolution: Pkm
  pokemon: IPokemon | IPokemonEntity
  stages: number
  id: string
  targetX: number | null
  targetY: number | null
  /** Ranged auto attack projectile; melee when absent. */
  projectile: AutoAttackProjectile | undefined
  itemsContainer: ItemsContainer
  orientation: Orientation
  action: PokemonActionState
  moveManager: MoveTo
  lifebar: Lifebar | undefined
  detail: GamePokemonDetailDOMWrapper | GameDialog | null = null
  /** Ranged auto attacks on their way to this Pokemon; their arrival draws the hit. */
  incomingProjectiles: IncomingProjectile[] = []
  hitFlash?: GameObjects.Sprite
  sprite: GameObjects.Sprite
  shadow?: GameObjects.Sprite
  wound: GameObjects.Sprite | undefined
  burn: GameObjects.Sprite | undefined
  sleep: GameObjects.Sprite | undefined
  silence: GameObjects.Sprite | undefined
  fatigue: GameObjects.Sprite | undefined
  freeze: GameObjects.Sprite | undefined
  confusion: GameObjects.Sprite | undefined
  paralysis: GameObjects.Sprite | undefined
  pokerus: GameObjects.Sprite | undefined
  possessed: GameObjects.Sprite | undefined
  locked: GameObjects.Sprite | undefined
  blinded: GameObjects.Sprite | undefined
  armorReduction: GameObjects.Sprite | undefined
  charm: GameObjects.Sprite | undefined
  flinch: GameObjects.Sprite | undefined
  curse: GameObjects.Sprite | undefined
  poison: GameObjects.Sprite | undefined
  protect: GameObjects.Sprite | undefined
  resurrection: GameObjects.Sprite | undefined
  safeguard: GameObjects.Sprite | undefined
  reflectShield: GameObjects.Sprite | undefined
  electricField: GameObjects.Sprite | undefined
  psychicField: GameObjects.Sprite | undefined
  grassField: GameObjects.Sprite | undefined
  fairyField: GameObjects.Sprite | undefined
  stellarParticles: GameObjects.Particles.ParticleEmitter | undefined
  curseVulnerability: GameObjects.Sprite | undefined
  curseWeakness: GameObjects.Sprite | undefined
  curseTorment: GameObjects.Sprite | undefined
  curseFate: GameObjects.Sprite | undefined
  light: GameObjects.Sprite | undefined
  cookingPot: GameObjects.Sprite | undefined
  playerId: string
  shouldShowTooltip: boolean
  flip: boolean
  /** Will prevent another anim to play before current one is completed. */
  animationLocked: boolean = false
  /** Scene time when the current basic attack animation ends. */
  private attackAnimationEndsAt = 0
  private attackAnimationId = 0
  /** Duration in ms of the current basic attack animation. */
  attackAnimationDuration = 0
  skydiving: boolean = false
  dishes: Item[] = []
  dishesSprites: GameObjects.Sprite[] = []
  inBattle: boolean = false
  floatingTween?: Phaser.Tweens.Tween
  troopers?: PokemonSprite[]
  isTeleporting: boolean = false
  emoteBubble: EmoteBubble | null
  private readonly bodyContainer: GameObjects.Container

  constructor(
    scene: GameScene | DebugScene,
    x: number,
    y: number,
    pokemon: IPokemonEntity | IPokemon,
    playerId: string,
    inBattle: boolean,
    flip: boolean
  ) {
    super(
      scene,
      x,
      y,
      CELL_VISUAL_WIDTH,
      CELL_VISUAL_HEIGHT,
      playerId !== scene.uid
    )
    this.scene = scene
    this.flip = flip
    this.playerId = playerId
    this.shouldShowTooltip = true
    this.pokemon = pokemon
    this.stages = getPokemonData(pokemon.name).stages
    this.evolution = inBattle ? Pkm.DEFAULT : (pokemon as IPokemon).evolution
    this.width = CELL_VISUAL_WIDTH
    this.height = CELL_VISUAL_HEIGHT
    this.name = pokemon.name
    this.id = pokemon.id
    this.targetX = null
    this.targetY = null
    this.emoteBubble = null
    this.projectile = PokemonAnimations[pokemon.name]?.projectile
    this.inBattle = inBattle
    const m = <MoveToPlugin>scene.plugins.get("rexMoveTo")
    this.moveManager = m.add(this, {
      speed: 300,
      rotateToTarget: false
    })

    if (isEntity(pokemon)) {
      this.orientation = pokemon.orientation
      this.action = pokemon.action
    } else {
      this.orientation = Orientation.DOWNLEFT
      this.action = PokemonActionState.IDLE
    }

    const textureIndex = scene.textures.exists(this.pokemon.index)
      ? this.pokemon.index
      : "0000"
    this.sprite = new GameObjects.Sprite(scene, 0, 0, "loading_pokeball")
    this.sprite.anims.play("loading_pokeball")
    const baseHP = getPokemonData(pokemon.name).hp
    const maxHP = inBattle
      ? pokemon.maxHP
      : schemaValues(pokemon.items).reduce(
          (acc, item) => acc + (ItemStats[item]?.[Stat.HP] ?? 0),
          pokemon.maxHP
        )
    const scale = 2 * Math.sqrt(1 + (maxHP - baseHP) / baseHP)
    this.sprite
      .setScale(scale)
      .setDepth(DEPTH.POKEMON)
      .setTint(getRegionTint(scene.mapName, preference("colorblindMode")))

    this.itemsContainer = new ItemsContainer(
      scene as GameScene,
      pokemon.items ?? new SetSchema(),
      this.sprite.width / 2 + 25,
      -35,
      this.id,
      playerId
    )

    const hasShadow = PokemonAnimations[pokemon.name]?.noShadow !== true
    if (hasShadow) {
      this.shadow = new GameObjects.Sprite(
        scene,
        0,
        POKEMON_SHADOW_Y_OFFSET,
        textureIndex
      )
      this.shadow
        .setVisible(false)
        .setScale(2, 2)
        .setDepth(DEPTH.POKEMON_SHADOW)
      if (
        preference("colorblindMode") &&
        isEntity(pokemon) &&
        playerId !== scene.uid &&
        isGameScene(scene) &&
        scene.spectate === false
      ) {
        this.shadow.setTint(0xff0000).setTintMode(Phaser.TintModes.FILL)
      }
      this.add(this.shadow)
    }
    this.add(this.sprite)
    this.bodyContainer = new GameObjects.Container(scene)
    this.add(this.bodyContainer)

    if (isEntity(pokemon)) {
      this.addStatusEffectsSprites(pokemon)
    }
    if (pokemon.items.has(Item.BERSERK_GENE)) {
      this.changeSkinColor(Item.BERSERK_GENE)
    } else if (pokemon.items.has(Item.DIRE_HIT)) {
      this.changeSkinColor(Item.DIRE_HIT)
    }
    if (pokemon.items.has(Item.AIR_BALLOON)) {
      this.addFloatingAnimation()
    }
    if (
      pokemon.types.has(Synergy.STELLAR) ||
      (pokemon.name === Pkm.EGG && pokemon.shiny)
    ) {
      this.addStellarEffect()
    }
    this.add(this.itemsContainer)

    if (isEntity(pokemon)) {
      this.addLifeBar({ scene })
    } else {
      if (pokemon.dishes.size > 0) {
        this.updateDishes(schemaValues(pokemon.dishes))
      }
    }

    this.draggable =
      playerId === scene.uid &&
      !inBattle &&
      isGameScene(scene) &&
      scene.spectate === false
    this.setDepth(DEPTH.POKEMON)

    // Sort by y once moves and tweens of the frame are applied. A pokemon given another depth band
    // (dragged, trooper) keeps it until it is set back to DEPTH.POKEMON.
    const sortByY = () => {
      if (Math.floor(this.depth) !== DEPTH.POKEMON) return
      const depth = pokemonDepthAtY(this.y)
      if (depth !== this.depth) this.setDepth(depth)
    }
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, sortByY)
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, sortByY)
    })

    // prevents persisting details between game transitions
    if (
      isGameScene(this.scene) &&
      this.scene.lastPokemonDetail &&
      !isReplayRoom(this.scene.room)
    ) {
      this.scene.lastPokemonDetail.closeDetail()
      this.scene.lastPokemonDetail = null
    }

    this.lazyLoadAnimations(scene).then(() => {
      if (!this.sprite.scene) return
      this.sprite.setTexture(
        scene.textures.exists(this.pokemon.index) ? this.pokemon.index : "0000"
      )

      this.sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        this.animationLocked = false
        // go back to idle anim if no more animation in queue
        scene.animationManager?.animatePokemon(this, pokemon.action, this.flip)
      })

      scene.animationManager?.animatePokemon(this, pokemon.action, this.flip)
      this.shadow?.setVisible(true)
      if (!isEntity(pokemon) && pokemon.supercharged) {
        this.superchargeAnimation(scene, true, false)
      }
      this.emit("loaded")
    })
  }

  private addBodyAttachment(object: GameObjects.GameObject) {
    this.bodyContainer.add(object)
    this.bringToTop(this.bodyContainer)
  }

  updateBodyAttachments(follow = true) {
    const fallbackDirection = this.flip
      ? OrientationFlip[this.orientation]
      : this.orientation
    const frameName = this.sprite.frame.name
    const action =
      typeof frameName === "string"
        ? animationTypes.get(frameName.split("/")[1])
        : undefined
    const direction = bodyReferenceDirection(
      frameName,
      fallbackDirection,
      action !== undefined && isAnimationOriented(action, this.pokemon.index)
    )
    const displacement = follow
      ? getSpriteBodyOffsetDisplacement(this.scene, this.sprite, direction)
      : { x: 0, y: 0 }
    this.bodyContainer.setPosition(displacement.x, displacement.y)
  }

  get positionX(): number {
    return this.pokemon.positionX
  }

  get positionY(): number {
    return this.pokemon.positionY
  }

  /** Pass `out` to reuse a point; the matrices are shared, so this allocates nothing then. */
  getBodyWorldCenter(out?: { x: number; y: number }) {
    return this.bodyContainer
      .getWorldTransformMatrix(bodyWorldMatrix, bodyParentMatrix)
      .transformPoint(0, 0, out)
  }

  /**
   * Where the part that fires an auto attack (a cannon, antlers) is on this Pokemon this frame: `origin`
   * gives, per sprite direction, the sprite px from the body center of the frame shown, placed in the
   * world as the sprite draws it.
   */
  getAutoAttackOriginPoint(
    origin: Record<Orientation, BodyPoint>,
    out = { x: 0, y: 0 }
  ) {
    const source = this.sprite
    const frameName = source?.frame.name
    const body =
      source?.active && typeof frameName === "string"
        ? getPokemonBodyOffset(this.scene, source.texture.key, frameName)
        : undefined
    if (!body || typeof frameName !== "string") {
      return this.getBodyWorldCenter(out)
    }
    const [dx, dy] =
      origin[bodyReferenceDirection(frameName, this.orientation, true)]
    // The middle of that source pixel, mirrored like a flipped sprite (see getVisibleWorldRect).
    const x = body[0] + dx + 0.5
    const y = body[1] + dy + 0.5
    return source
      .getWorldTransformMatrix(bodyWorldMatrix, bodyParentMatrix)
      .transformPoint(
        source.flipX
          ? source.frame.realWidth - x - source.displayOriginX
          : x - source.displayOriginX,
        y - source.displayOriginY,
        out
      )
  }

  /**
   * For a projectile fired from a part of this Pokemon, follows where that part is: a beam's charge every
   * frame, a flying head at the shot. Once this Pokemon is gone, `out` is left as it was.
   */
  followAutoAttackOrigin(projectile: AutoAttackProjectile) {
    const origin = getAutoAttackProjectileOrigin(projectile)
    if (!origin) return
    return (out: { x: number; y: number }) =>
      this.active && this.sprite?.active
        ? this.getAutoAttackOriginPoint(origin, out)
        : out
  }

  /** Where the Pokemon stands on the ground: the middle of its visible shadow. */
  getGroundWorldPoint(out?: { x: number; y: number }) {
    const local =
      this.shadow?.active && this.shadow.frame
        ? getShadowLocalCenter(this.shadow)
        : { x: 0, y: POKEMON_SHADOW_Y_OFFSET }
    return this.getWorldTransformMatrix(
      bodyWorldMatrix,
      bodyParentMatrix
    ).transformPoint(local.x, local.y, out)
  }

  /** Screen px per art pixel of this Pokemon's auto attacks, from its ATK against its base ATK. */
  getAutoAttackArtScale() {
    return getAutoAttackArtScale(
      this.pokemon.atk,
      getBaseAtk(this.pokemon.name)
    )
  }

  /**
   * The flight of an auto attack projectile from this Pokemon to its target, homing on the target's body,
   * or on its feet for a projectile that travels along the ground. `aimOffset` picks a random spot near
   * the body for projectiles that do not fly straight. `duration` is the flight's, in ms: it limits how
   * fast a floating projectile sways.
   */
  planAutoAttackFlight(
    projectile: AutoAttackProjectile,
    target: PokemonSprite | undefined,
    fallbackX: number,
    fallbackY: number,
    aimOffset: boolean,
    duration: number
  ) {
    const targetActive = target?.active === true
    if (autoAttackProjectileTravelsUnderground(projectile)) {
      const start = this.getGroundWorldPoint()
      const end = targetActive
        ? target.getGroundWorldPoint()
        : { x: fallbackX, y: fallbackY + POKEMON_SHADOW_Y_OFFSET }
      // Start just ahead of the caster's feet, so the wave leaves from under it.
      const distance = Math.hypot(end.x - start.x, end.y - start.y)
      const lead = distance > 0 ? Math.min(8, distance / 2) / distance : 0
      const launch = {
        x: start.x + (end.x - start.x) * lead,
        y: start.y + (end.y - start.y) * lead
      }
      const groundTarget = target && {
        get active() {
          return target.active
        },
        getBodyWorldCenter: (out?: { x: number; y: number }) =>
          target.getGroundWorldPoint(out)
      }
      return {
        launch,
        end,
        flight: new HomingProjectileFlight(
          launch.x,
          launch.y,
          end.x,
          end.y,
          groundTarget,
          0,
          0,
          true
        )
      }
    }
    const bodyCenter = this.getBodyWorldCenter()
    const aim = targetActive
      ? target.getBodyWorldCenter()
      : { x: fallbackX, y: fallbackY }
    // A projectile fired from a part of the caster leaves from it.
    const origin = getAutoAttackProjectileOrigin(projectile)
    const launch = origin
      ? this.getAutoAttackOriginPoint(origin)
      : getAutoAttackLaunchPoint(
          bodyCenter.x,
          bodyCenter.y,
          aim.x,
          aim.y,
          this.getVisibleWorldRect()
        )
    // A straight or floating projectile aims at the body itself: no arc, no random offset.
    const straight = autoAttackProjectileFliesStraight(projectile)
    const wobble = getAutoAttackProjectileWobble(projectile, duration)
    const offset = aimOffset && !straight && !wobble
    return {
      launch,
      end: { x: fallbackX, y: fallbackY },
      flight: new HomingProjectileFlight(
        launch.x,
        launch.y,
        fallbackX,
        fallbackY,
        target,
        offset ? randomBetween(-5, 5) : 0,
        offset ? randomBetween(-5, 5) : 0,
        straight,
        wobble,
        getAutoAttackProjectileTelekinesis(projectile)
      )
    }
  }

  /**
   * World box of the sprite's visible pixels. Atlas frames are trimmed: frame.x/y place the kept pixels in
   * the source frame, and a flipped sprite mirrors them about the origin, as Phaser draws it.
   */
  getVisibleWorldRect(): WorldRect | undefined {
    const source = this.sprite
    if (!source?.active || source.texture.key === "loading_pokeball") return
    const { frame } = source
    const left = source.flipX
      ? frame.realWidth - source.displayOriginX - frame.x - frame.cutWidth
      : frame.x - source.displayOriginX
    const top = frame.y - source.displayOriginY
    const matrix = source.getWorldTransformMatrix(
      bodyWorldMatrix,
      bodyParentMatrix
    )
    const rect = {
      left: Infinity,
      top: Infinity,
      right: -Infinity,
      bottom: -Infinity
    }
    for (const [x, y] of [
      [left, top],
      [left + frame.cutWidth, top + frame.cutHeight]
    ]) {
      const point = matrix.transformPoint(x, y, scratchPoint)
      rect.left = Math.min(rect.left, point.x)
      rect.right = Math.max(rect.right, point.x)
      rect.top = Math.min(rect.top, point.y)
      rect.bottom = Math.max(rect.bottom, point.y)
    }
    return rect
  }

  registerIncomingProjectile(
    attackerId: string,
    attackerIndex: string,
    arrivesAt: number
  ): IncomingProjectile | undefined {
    if (!this.scene) return
    const now = this.scene.time.now
    this.incomingProjectiles = this.incomingProjectiles.filter(
      (incoming) => incoming.arrivesAt > now - 1000
    )
    const incoming = { attackerId, attackerIndex, arrivesAt }
    this.incomingProjectiles.push(incoming)
    return incoming
  }

  /**
   * True when this damage is a projectile's: its arrival draws the hit, and a projectile waiting for it
   * draws it now. Only auto attack damage matches, so an ability's damage never hides a projectile's dodge.
   */
  claimDamageForProjectile(message: {
    index: string
    attackerId?: string
    autoAttack?: boolean
  }) {
    // A sprite still listed while being destroyed has no scene left.
    if (!this.scene) return false
    // Old replays carry no attacker id: match the species and take any damage.
    const legacy = message.attackerId === undefined
    if (!legacy && !message.autoAttack) return false
    const now = this.scene.time.now
    const fromAttacker = (incoming: IncomingProjectile) =>
      legacy
        ? incoming.attackerIndex === message.index
        : incoming.attackerId === message.attackerId
    const sameAttack = this.incomingProjectiles.find(
      (incoming) =>
        fromAttacker(incoming) &&
        incoming.damagedAt !== undefined &&
        now - incoming.damagedAt <= SAME_ATTACK_DAMAGE_WINDOW
    )
    if (sameAttack) return true
    let match: IncomingProjectile | undefined
    for (const incoming of this.incomingProjectiles) {
      if (
        fromAttacker(incoming) &&
        incoming.damagedAt === undefined &&
        !incoming.dodged &&
        incoming.arrivesAt - now <= PROJECTILE_DAMAGE_MATCH_WINDOW &&
        now - incoming.arrivesAt <= PROJECTILE_DAMAGE_GRACE &&
        (!match || incoming.arrivesAt < match.arrivesAt)
      ) {
        match = incoming
      }
    }
    if (!match) return false
    match.damagedAt = now
    match.onDamage?.()
    return true
  }

  flashHit() {
    if (!this.scene) return
    const source = this.sprite
    if (!source?.active || source.texture.key === "loading_pokeball") return
    this.hitFlash?.destroy()
    const flash = this.scene.add
      .sprite(source.x, source.y, source.texture.key, source.frame.name)
      .setOrigin(source.originX, source.originY)
      .setScale(source.scaleX, source.scaleY)
      .setFlip(source.flipX, source.flipY)
      .setTintMode(Phaser.TintModes.FILL)
      .setTint(0xffffff)
      .setAlpha(HIT_FLASH_ALPHA)
    this.addAt(flash, this.getIndex(source) + 1)
    this.hitFlash = flash
    this.scene.time.delayedCall(HIT_FLASH_DURATION, () => {
      flash.destroy()
      if (this.hitFlash === flash) this.hitFlash = undefined
    })
  }

  lazyLoadAnimations(scene: GameScene | DebugScene): Promise<void> {
    return new Promise((resolve) => {
      const { index, shiny } = this.pokemon
      const tint = getPokemonSpriteTint(index, shiny)
      const pokemonSpriteKey = `${index}/${tint}`
      const loadAnimations = () => {
        scene.animationManager?.createPokemonAnimations(index, tint)
        resolve()
      }

      let spriteCount = spriteCountPerPokemon.get(pokemonSpriteKey) ?? 0
      if (spriteCount === 0 && scene?.animationManager) {
        if (scene.textures.exists(index) === false) {
          // needs to load the atlas & textures first
          loadCompressedAtlas(scene, index).then(loadAnimations)
        } else {
          loadAnimations()
        }
      } else {
        if (scene?.load.isLoading()) {
          scene.load.once("complete", loadAnimations)
        } else {
          loadAnimations()
        }
      }
      spriteCount++

      spriteCountPerPokemon.set(pokemonSpriteKey, spriteCount)
    })
  }

  unloadAnimations(
    scene: GameScene | DebugScene | undefined,
    indexToUnload: string,
    tintToUnload: PokemonTint
  ) {
    const tint = getPokemonSpriteTint(
      indexToUnload,
      tintToUnload === PokemonTint.SHINY
    )
    const pokemonSpriteKey = `${indexToUnload}/${tint}`
    let spriteCount = spriteCountPerPokemon.get(pokemonSpriteKey) ?? 0
    spriteCount = min(0)(spriteCount - 1)
    if (spriteCount === 0 && scene?.animationManager) {
      scene.animationManager?.unloadPokemonAnimations(indexToUnload, tint)
    }
    spriteCountPerPokemon.set(pokemonSpriteKey, spriteCount)
  }

  updateTooltipPosition() {
    if (this.detail) {
      const pkmCenter = this.sprite.getCenter(undefined, true)
      const boundsScene = this.scene.cameras.main.worldView

      let x = +60
      let y = -175
      const tooltipWidth = this.detail.dom.clientWidth
      const tooltipHeight = this.detail.dom.clientHeight
      const showDetailsOnHover = preference("showDetailsOnHover")

      if (this.input && showDetailsOnHover) {
        x += this.input.localX
        y += this.input.localY
      }
      if (pkmCenter.x + x + tooltipWidth > boundsScene.right) {
        // show to the left instead
        x = -80 - tooltipWidth
        if (this.input && showDetailsOnHover) {
          x += this.input.localX
        }
      }

      const tooltipBottom = pkmCenter.y + y + tooltipHeight

      if (pkmCenter.y + y < boundsScene.top) {
        // exceeds the top edge of the camera, adjusts
        y = boundsScene.top - pkmCenter.y + 10
      } else if (tooltipBottom > boundsScene.bottom) {
        // exceeds the bottom edge of the camera, adjusts
        y -= tooltipBottom - boundsScene.bottom + 10
      }
      this.detail.setPosition(x, y)
    }
  }

  destroy(fromScene?: boolean | undefined): void {
    const g = <GameScene>this.scene
    super.destroy(fromScene)
    this.closeDetail()
    this.unloadAnimations(
      g,
      this.pokemon.index,
      this.pokemon.shiny ? PokemonTint.SHINY : PokemonTint.NORMAL
    )
  }

  closeDetail() {
    if (this.detail) {
      this.detail.dom.remove()
      this.remove(this.detail, true)
      this.detail = null
    }
  }

  openDetail() {
    if (!isGameScene(this.scene)) return
    this.scene.closeTooltips()
    if (this.scene.lastPokemonDetail && this.scene.lastPokemonDetail !== this) {
      this.scene.lastPokemonDetail = null
    }

    this.detail = new GamePokemonDetailDOMWrapper(
      this.scene,
      0,
      0,
      this.pokemon,
      this.inBattle ? "battle" : "team",
      this.playerId === this.scene.uid
    )
    this.detail.setDepth(DEPTH.TOOLTIP).setOrigin(0, 0)
    this.updateTooltipPosition()
    this.detail.removeInteractive()
    this.add(this.detail)
    this.scene.lastPokemonDetail = this
  }

  onPointerDown(
    pointer: Phaser.Input.Pointer,
    event: Phaser.Types.Input.EventData
  ) {
    super.onPointerDown(pointer, event)
    if (
      this.shouldShowTooltip &&
      !preference("showDetailsOnHover") &&
      pointer.rightButtonDown() &&
      this.scene &&
      !this.detail
    ) {
      this.openDetail()
    } else {
      this.closeDetail()
    }
    if (pointer.leftButtonDown() && !this.inBattle) {
      this.emoteAnimation()
    }
  }

  onPointerUp(): void {
    super.onPointerUp()
    if (
      this.shouldShowTooltip &&
      preference("showDetailsOnHover") &&
      !this.detail
    ) {
      this.openDetail()
    }
  }

  onPointerOut(): void {
    super.onPointerOut()
    if (this.shouldShowTooltip && preference("showDetailsOnHover")) {
      this.closeDetail()
    }
  }

  onPointerOver(pointer: Phaser.Input.Pointer) {
    super.onPointerOver(pointer)

    if (
      preference("showDetailsOnHover") &&
      this.shouldShowTooltip &&
      this.detail == null &&
      !pointer.leftButtonDown() // we're dragging another pokemon
    ) {
      this.openDetail()
    }
  }

  /** Records a new basic attack animation lasting `duration` ms and returns its id. */
  startAttackAnimation(duration: number): number {
    this.attackAnimationEndsAt = this.scene.time.now + duration
    this.attackAnimationDuration = duration
    return ++this.attackAnimationId
  }

  /** Ends the basic attack animation `id`, unless another one started since. Returns whether it did. */
  endAttackAnimation(id: number): boolean {
    if (this.attackAnimationId !== id) return false
    this.attackAnimationEndsAt = 0
    return true
  }

  isPlayingAttackAnimation(): boolean {
    return !!this.scene && this.scene.time.now < this.attackAnimationEndsAt
  }

  attackAnimation(
    targetX: number,
    targetY: number,
    delayBeforeShoot: number,
    travelTime: number,
    attackDuration: number,
    onComplete?: () => void,
    projectiles?: GameObjects.Group,
    targetPokemon?: PokemonSprite
  ) {
    const scene = this.scene
    const projectile = this.projectile
    if (!projectile) {
      const targetIsLungingBack =
        targetPokemon?.action === PokemonActionState.ATTACK &&
        !targetPokemon.ranged &&
        targetPokemon.targetX === this.positionX &&
        targetPokemon.targetY === this.positionY
      const minimumTargetGap = targetPokemon
        ? getMeleeContactGap(
            { x: this.x, y: this.y },
            { x: targetPokemon.x, y: targetPokemon.y },
            {
              width: this.sprite.displayWidth,
              height: this.sprite.displayHeight
            },
            {
              width: targetPokemon.sprite.displayWidth,
              height: targetPokemon.sprite.displayHeight
            }
          )
        : 0
      this.playMeleeLunge(
        targetX,
        targetY,
        delayBeforeShoot,
        attackDuration,
        minimumTargetGap,
        targetIsLungingBack
      )
      onComplete?.()
      return
    }
    const LATENCY_COMPENSATION = 20
    const coordinatesTarget = transformEntityCoordinates(
      targetX,
      targetY,
      this.flip
    )
    const projectileDuration = min(250)(travelTime)
    const { launch, end, flight } = this.planAutoAttackFlight(
      projectile,
      targetPokemon,
      coordinatesTarget[0],
      coordinatesTarget[1],
      true,
      projectileDuration
    )
    const followOrigin = this.followAutoAttackOrigin(projectile)
    const projectileSprite = createAutoAttackProjectile(
      scene,
      projectile,
      launch.x,
      launch.y,
      end.x,
      end.y,
      this.getAutoAttackArtScale(),
      followOrigin
    )
    const incoming = targetPokemon?.registerIncomingProjectile(
      this.id,
      this.pokemon.index,
      scene.time.now +
        delayBeforeShoot -
        LATENCY_COMPENSATION +
        projectileDuration
    )

    projectiles?.add(projectileSprite)
    const followFlight = (progress: number) => {
      flight.update(progress)
      projectileSprite
        .setPosition(flight.position.x, flight.position.y)
        .setRotation(flight.angle)
    }
    followFlight(0)
    let completionTimer: Phaser.Time.TimerEvent | undefined
    addProjectileFlightTween(scene, projectileSprite, {
      duration: projectileDuration,
      delay: delayBeforeShoot - LATENCY_COMPENSATION,
      onUpdate: followFlight,
      onComplete: () => {
        followFlight(1)
        // The impact takes over at once: a projectile left on screen reads as a second hit.
        projectileSprite.setVisible(false)
        projectileSprite.emit("arrive")
        const finish = () => {
          completionTimer = scene.time.delayedCall(1000 / 60, () => {
            if (!projectileSprite.active) return
            projectileSprite.destroy()
            onComplete?.()
          })
        }
        resolveProjectileArrival(
          scene,
          incoming,
          () => {
            if (!projectileSprite.active) return
            projectileSprite.emit("impact")
            showProjectileImpact(scene, targetPokemon)
            finish()
          },
          () => {
            if (projectileSprite.active) finish()
          }
        )
      },
      onStop: (projectileDestroyed) => {
        completionTimer?.remove()
        if (!projectileDestroyed) projectileSprite.destroy()
      },
      onStart: () => {
        // The part that fires moves through the attack: the shot leaves from where it is now.
        if (followOrigin) {
          const start = followOrigin({ x: launch.x, y: launch.y })
          flight.setStart(start.x, start.y)
          followFlight(0)
        }
        projectileSprite.setVisible(true)
        projectileSprite.emit("launch")
      }
    })
  }

  /** Whether the auto attack shoots a projectile instead of lunging in melee. */
  get ranged() {
    return this.projectile !== undefined
  }

  playMeleeLunge(
    targetX: number,
    targetY: number,
    hitTime: number,
    attackDuration: number,
    minimumTargetGap = 0,
    targetIsLungingBack = false
  ) {
    const visuals: {
      target: GameObjects.Sprite
      x: number
      y: number
    }[] = [{ target: this.sprite, x: 0, y: 0 }]
    if (this.shadow) {
      visuals.push({
        target: this.shadow,
        x: 0,
        y: POKEMON_SHADOW_Y_OFFSET
      })
    }
    for (const { target, x, y } of visuals) {
      this.scene.tweens.killTweensOf(target)
      target.setPosition(x, y)
    }

    const [targetScreenX, targetScreenY] = transformEntityCoordinates(
      targetX,
      targetY,
      this.flip
    )
    const lunge = getMeleeLungeOffset(
      { x: this.x, y: this.y },
      { x: targetScreenX, y: targetScreenY },
      Math.hypot(CELL_WIDTH / 2, CELL_HEIGHT / 2),
      minimumTargetGap,
      targetIsLungingBack
    )
    if (lunge.x === 0 && lunge.y === 0) return

    const recoveryDuration = Math.max(1, attackDuration - hitTime)
    const impactHoldDuration = Math.min(
      MELEE_LUNGE_IMPACT_HOLD,
      recoveryDuration / 2
    )
    for (const { target, x, y } of visuals) {
      this.scene.tweens.chain({
        targets: target,
        tweens: [
          {
            x: x + lunge.x,
            y: y + lunge.y,
            duration: Math.max(1, hitTime),
            ease: "Sine.easeOut"
          },
          {
            x: x + lunge.x,
            y: y + lunge.y,
            duration: impactHoldDuration,
            ease: "Linear"
          },
          {
            x,
            y,
            duration: Math.max(1, recoveryDuration - impactHoldDuration),
            ease: "Sine.easeIn"
          }
        ]
      })
    }
  }

  deathAnimation() {
    if (this.lifebar) {
      this.lifebar.setHp(0)
    }

    this.scene.add.tween({
      targets: [this],
      ease: "Linear",
      duration: 1500,
      delay: 0,
      alpha: {
        getStart: () => 1,
        getEnd: () => 0
      },
      onComplete: () => {
        this.destroy()
      }
    })

    if (this.troopers) {
      this.troopers.forEach((trooper, i) => {
        // all troopers run away when leader dies
        trooper.addFlinch()
        trooper.orientation = OrientationArray[(i + 6) % 8]
        const [dx, dy] = OrientationVector[(i + 5) % 8]
        const endX = trooper.x + 1000 * dx
        const endY = trooper.y + 1000 * dy

        this.scene.tweens.add({
          targets: trooper,
          x: endX,
          y: endY,
          ease: "Linear",
          duration: 5000,
          delay: 500,
          onStart: () => {
            trooper.animationLocked = false
            this.scene.animationManager?.animatePokemon(
              trooper,
              PokemonActionState.WALK,
              false
            )
          },
          onComplete: () => {
            trooper.destroy()
          }
        })
      })
    }
  }

  resurrectAnimation() {
    if (this.lifebar) {
      this.lifebar.setHp(0)
    }

    const resurrectAnim = this.scene.add.sprite(0, -10, "RESURRECT", "000")
    resurrectAnim.setDepth(DEPTH.BOOST_FRONT)
    resurrectAnim.setScale(2, 2)
    resurrectAnim.anims.play("RESURRECT")
    resurrectAnim.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      resurrectAnim.destroy()
    })

    this.add(resurrectAnim)
  }

  displayAnimation(anim: string, args: Partial<AbilityAnimationArgs> = {}) {
    return displayAbility({
      scene: this.scene as GameScene,
      pokemonsOnBoard: [],
      ability: anim,
      orientation: this.orientation,
      positionX: this.positionX,
      positionY: !this.inBattle
        ? this.positionY - 1
        : "team" in this.pokemon && this.pokemon.team === Team.RED_TEAM
          ? 4 - this.positionY
          : this.positionY,
      targetX: this.targetX ?? -1,
      targetY: this.targetY ?? -1,
      flip: this.flip,
      ap: this.pokemon.ap,
      data: args.data ?? {},
      ...args
    })
  }

  fishingAnimation() {
    this.displayAnimation("FISHING")
    const g = <GameScene>this.scene
    g.animationManager?.animatePokemon(this, PokemonActionState.HOP, this.flip)
    this.sprite.once(Phaser.Animations.Events.ANIMATION_REPEAT, () => {
      const g = <GameScene>this.scene
      g.animationManager?.animatePokemon(
        this,
        PokemonActionState.IDLE,
        this.flip
      )
    })
  }

  blossomAnimation() {
    const scene = <GameScene>this.scene
    const flowerPot = FlowerPots.find((pot) =>
      FlowerMonByPot[pot].includes(PkmByIndex[this.pokemon.index])
    )
    if (flowerPot) {
      scene.board?.flowerPokemonsInPots
        .find((p) => p.pokemon.index === this.pokemon.index)
        ?.destroy()
      const positions =
        "team" in this.pokemon && this.pokemon.team === Team.RED_TEAM
          ? this.flip
            ? FLOWER_POTS_POSITIONS_BLUE
            : FLOWER_POTS_POSITIONS_RED
          : this.flip
            ? FLOWER_POTS_POSITIONS_RED
            : FLOWER_POTS_POSITIONS_BLUE
      const [startX, startY] = positions[FlowerPots.indexOf(flowerPot)]
      addAbilitySprite(scene, Ability.PETAL_BLIZZARD, 0, [startX, startY - 24])
      this.moveManager.setEnable(false)
      this.setPosition(startX, startY)
      const [x, y] = transformEntityCoordinates(
        this.positionX,
        this.positionY,
        this.flip
      )

      scene.animationManager?.animatePokemon(
        this,
        PokemonActionState.HOP,
        this.flip,
        false
      )
      scene.tweens.add({
        targets: this,
        x,
        y,
        duration: 1000,
        onComplete: () => {
          this.moveManager.setEnable(true)
        }
      })
    }
  }

  nestAnimation(inBattle: boolean) {
    const scene = <GameScene>this.scene
    let nest: PokemonSprite | undefined
    if (scene.battle && inBattle) {
      nest = [...scene.battle.pokemonSprites.values()].find(
        (p) => p.name === Pkm.BUG_NEST
      )
    } else if (scene.board && !inBattle) {
      nest = [...scene.board.pokemons.values()].find(
        (p) => p.name === Pkm.BUG_NEST
      )
    }
    if (nest) {
      this.moveManager.setEnable(false)

      const [x, y] = inBattle
        ? transformEntityCoordinates(this.positionX, this.positionY, this.flip)
        : transformBoardCoordinates(this.positionX, this.positionY)

      this.setScale(0.2)
      this.setPosition(nest.x, nest.y)

      scene.animationManager?.animatePokemon(
        this,
        PokemonActionState.HOP,
        this.flip,
        false
      )
      scene.tweens.add({
        targets: this,
        x,
        y,
        duration: 1000,
        scale: 1,
        onComplete: () => {
          this.moveManager.setEnable(true)
        }
      })
    }
  }

  emoteAnimation() {
    const g = <GameScene>this.scene
    if (!g.animationManager) return
    g.animationManager.animatePokemon(
      this,
      PokemonActionState.EMOTE,
      this.flip,
      false
    )
  }

  evolutionAnimation() {
    this.displayAnimation("EVOLUTION")
    this.emoteAnimation()
  }

  spawnAnimation() {
    this.displayAnimation("SPAWN")
    this.emoteAnimation()
  }

  hatchAnimation() {
    this.displayAnimation("HATCH")
    const g = <GameScene>this.scene
    g.animationManager?.animatePokemon(
      this,
      PokemonActionState.EMOTE,
      this.flip,
      false
    )
  }

  cookAnimation(dishes: Item[]) {
    this.pokemon.action = PokemonActionState.IDLE
    this.orientation = Orientation.DOWNLEFT
    this.cookingPot?.destroy()
    this.lifebar?.destroy()
    this.emoteAnimation()
    dishes.forEach((item, i) => {
      const shinyEffect = this.scene.add.sprite(this.x, this.y, "shine")
      shinyEffect.setScale(2).setDepth(DEPTH.ITEM_FOUND)
      shinyEffect.play("shine")
      const itemSprite = this.scene.add.sprite(
        this.x,
        this.y,
        "item",
        item + ".png"
      )
      itemSprite.setScale(0.5).setDepth(DEPTH.ITEM_FOUND)
      this.scene.tweens.add({
        targets: [itemSprite, shinyEffect],
        ease: Phaser.Math.Easing.Quadratic.Out,
        duration: 1000,
        y: this.y - 70,
        x: this.x + (i - (dishes.length - 1) / 2) * 70,
        onComplete: () => {
          setTimeout(() => {
            itemSprite.destroy()
            shinyEffect.destroy()
          }, 1000)
          if (this.lifebar) {
            this.lifebar.destroy()
            delete this.lifebar
          }
        }
      })
    })
  }

  digAnimation(buriedItem: Item | null) {
    this.orientation = Orientation.UP
    const g = <GameScene>this.scene
    g.animationManager?.animatePokemon(
      this,
      PokemonActionState.WALK,
      false,
      true
    )
    this.displayAnimation("DIG")
    setTimeout(() => {
      this.orientation = Orientation.DOWNLEFT
      this.animationLocked = false
      g.animationManager?.animatePokemon(this, PokemonActionState.IDLE, false)
      if (buriedItem) {
        this.emoteAnimation()
        const shinyEffect = this.scene.add.sprite(this.x, this.y, "shine")
        shinyEffect.setScale(2).setDepth(DEPTH.ITEM_FOUND)
        shinyEffect.play("shine")
        const itemSprite = this.scene.add.sprite(
          this.x,
          this.y,
          "item",
          buriedItem + ".png"
        )
        itemSprite.setScale(0.5).setDepth(DEPTH.ITEM_FOUND)

        this.scene.tweens.add({
          targets: [itemSprite, shinyEffect],
          ease: Phaser.Math.Easing.Quadratic.Out,
          duration: 1000,
          y: this.y - 70,
          x: this.x,
          onComplete: () => {
            setTimeout(() => {
              itemSprite.destroy()
              shinyEffect.destroy()
              if (buriedItem === Item.COIN) {
                g.displayMoneyGain(this.x, this.y - 70, 1)
              } else if (buriedItem === Item.NUGGET) {
                g.displayMoneyGain(this.x, this.y - 70, 3)
              } else if (buriedItem === Item.BIG_NUGGET) {
                g.displayMoneyGain(this.x, this.y - 70, 10)
              }
            }, 1000)
          }
        })
      }
    }, 1000)
  }

  superchargeAnimation(
    scene: GameScene | DebugScene,
    alreadyActive: boolean,
    onEntity: boolean
  ) {
    this.addElectricField()
    this.sprite.enableFilters()
    this.sprite.filters?.internal.addGlow(0xffff00, 4, 0, 0.1)
    this.emoteAnimation()
    if (!alreadyActive) {
      if (!preference("disableCameraShake")) scene.cameras.main.flash(250)
      this.displayAnimation(Ability.THUNDER_SHOCK, {
        targetX: this.positionX,
        targetY: onEntity ? this.positionY : this.positionY - 1
      })
    }
  }

  updateDishes(dishes: Item[]) {
    this.dishes = dishes
    this.dishesSprites.forEach((sprite) => sprite.destroy())
    if (dishes.length > 0) {
      dishes.forEach((dish, i) => {
        const dishSprite = this.scene.add
          .sprite((i - (dishes.length - 1) / 2) * 20, 20, "item", dish + ".png")
          .setScale(0.25)
        this.add(dishSprite)
        this.dishesSprites.push(dishSprite)
      })
    }
  }

  specialAttackAnimation(pokemon: IPokemonEntity) {
    let anim =
      PokemonAnimations[PkmByIndex[pokemon.index]].ability ??
      DEFAULT_POKEMON_ANIMATION_CONFIG.ability
    if (pokemon.skill === Ability.LASER_BLADE && pokemon.count.ult % 2 === 0) {
      anim =
        PokemonAnimations[PkmByIndex[pokemon.index]].emote ??
        DEFAULT_POKEMON_ANIMATION_CONFIG.emote
    }
    if (pokemon.skill === Ability.GROWTH) {
      this.sprite.setScale(2 + 0.5 * pokemon.count.ult)
    }

    const attackSpeed = getAttackSpeed(pokemon.speed, pokemon.status.paralysis)
    this.scene.animationManager?.play(this, anim, {
      flip: this.flip,
      lock: true,
      repeat: 0,
      timeScale: (duration) =>
        getAbilityAnimTimeScale(duration, attackSpeed, pokemon.skill)
    })
  }

  addLifeBar({
    scene,
    showHP = true,
    showPP = this.pokemon.maxPP !== undefined
  }: {
    scene: GameScene | DebugScene
    showHP?: boolean
    showPP?: boolean
  }) {
    if (!this.pokemon) return
    this.lifebar?.destroy()
    this.lifebar = new Lifebar({
      scene,
      owner: this,
      x: 0,
      y: 25,
      maxHP: this.pokemon.maxHP,
      hp: this.pokemon.hp,
      shield: this.pokemon.shield,
      maxPP: this.pokemon.maxPP,
      pp: this.pokemon.pp,
      team: isEntity(this.pokemon) ? this.pokemon.team : Team.BLUE_TEAM,
      flip: this.flip,
      showHP,
      showPP
    })
    this.lifebar.draw()
  }

  addStatusEffectsSprites(pokemon: IPokemonEntity) {
    if (pokemon.status.light) {
      this.addLight()
    }
    if (pokemon.status.wound) {
      this.addWound()
    }
    if (pokemon.status.burn) {
      this.addBurn()
    }
    if (pokemon.status.sleep) {
      this.addSleep()
    }
    if (pokemon.status.silence) {
      this.addSilence()
    }
    if (pokemon.status.fatigue) {
      this.addFatigue()
    }
    if (pokemon.status.freeze) {
      this.addFreeze()
    }
    if (pokemon.status.confusion) {
      this.addConfusion()
    }
    if (pokemon.status.paralysis) {
      this.addParalysis()
    }
    if (pokemon.status.pokerus) {
      this.addPokerus()
    }
    if (pokemon.status.possessed) {
      this.addPossessed()
    }
    if (pokemon.status.locked) {
      this.addLocked()
    }
    if (pokemon.status.blinded) {
      this.addBlinded()
    }
    if (pokemon.status.armorReduction) {
      this.addArmorReduction()
    }
    if (pokemon.status.charm) {
      this.addCharm()
    }
    if (pokemon.status.flinch) {
      this.addFlinch()
    }
    if (pokemon.status.curse) {
      this.addCurse()
    }
    if (pokemon.status.poisonStacks > 0) {
      this.addPoison(pokemon.status.poisonStacks)
    }
    if (pokemon.status.protect) {
      this.addProtect()
    }
    if (pokemon.status.resurrection) {
      this.addResurrection()
    }
    if (pokemon.status.safeguard && pokemon.passive !== Passive.INANIMATE) {
      this.addSafeguard()
    }
    if (pokemon.status.spikeArmor) {
      this.addReflectShieldAnim()
    }
    if (pokemon.status.magicBounce) {
      this.addReflectShieldAnim(0xffa0ff)
    }
    if (pokemon.status.reflect) {
      this.addReflectShieldAnim(0xff3030)
    }
    if (pokemon.status.electricField) {
      this.addElectricField()
    }
    if (pokemon.status.psychicField) {
      this.addPsychicField()
    }
    if (pokemon.status.grassField) {
      this.addGrassField()
    }
    if (pokemon.status.fairyField) {
      this.addFairyField()
    }
    if (pokemon.status.curseVulnerability) {
      this.addCurseVulnerability()
    }
    if (pokemon.status.curseWeakness) {
      this.addCurseWeakness()
    }
    if (pokemon.status.curseTorment) {
      this.addCurseTorment()
    }
    if (pokemon.status.curseFate) {
      this.addCurseFate()
    }
  }

  addWound() {
    if (!this.wound) {
      this.wound = this.scene.add
        .sprite(0, -30, "status", "WOUND/000.png")
        .setScale(2)
      this.wound.anims.play("WOUND")
      this.addBodyAttachment(this.wound)
    }
  }

  removeWound() {
    if (this.wound) {
      this.bodyContainer.remove(this.wound, true)
      this.wound = undefined
    }
  }

  addBurn() {
    if (!this.burn) {
      this.burn = this.scene.add
        .sprite(0, -30, "status", "BURN/000.png")
        .setScale(
          isEntity(this.pokemon) &&
            this.pokemon.effects.has(EffectEnum.TAR_SHOT)
            ? 3
            : 2
        )
      this.burn.anims.play("BURN")
      this.addBodyAttachment(this.burn)
    }
  }

  removeBurn() {
    if (this.burn) {
      this.bodyContainer.remove(this.burn, true)
      this.burn = undefined
    }
  }

  addSleep() {
    if (!this.sleep) {
      this.sleep = this.scene.add
        .sprite(0, -30, "status", "SLEEP/000.png")
        .setScale(2)
      this.sleep.anims.play("SLEEP")
      this.addBodyAttachment(this.sleep)
    }
  }

  removeSleep() {
    if (this.sleep) {
      this.bodyContainer.remove(this.sleep, true)
      this.sleep = undefined
    }
  }

  addSilence() {
    if (!this.silence) {
      this.silence = this.scene.add
        .sprite(0, -30, "status", "SILENCE/000.png")
        .setScale(2)
      this.silence.anims.play("SILENCE")
      this.addBodyAttachment(this.silence)
    }
  }

  removeSilence() {
    if (this.silence) {
      this.bodyContainer.remove(this.silence, true)
      this.silence = undefined
    }
  }

  addFatigue() {
    if (!this.fatigue) {
      this.fatigue = this.scene.add
        .sprite(0, -10, "status", "FATIGUE/000.png")
        .setScale(2)
      this.fatigue.anims.play("FATIGUE")
      this.addBodyAttachment(this.fatigue)
    }
  }

  removeFatigue() {
    if (this.fatigue) {
      this.bodyContainer.remove(this.fatigue, true)
      this.fatigue = undefined
    }
  }

  addFreeze() {
    if (!this.freeze) {
      this.freeze = this.scene.add
        .sprite(0, 0, "status", "FREEZE/000.png")
        .setScale(2)
      this.freeze.anims.play("FREEZE")
      this.addBodyAttachment(this.freeze)
    }
  }

  removeFreeze() {
    if (this.freeze) {
      this.bodyContainer.remove(this.freeze, true)
      this.freeze = undefined
    }
  }

  addConfusion() {
    if (!this.confusion) {
      this.confusion = this.scene.add
        .sprite(0, -30, "status", "CONFUSION/000.png")
        .setScale(2)
      this.confusion.anims.play("CONFUSION")
      this.addBodyAttachment(this.confusion)
    }
  }

  removeConfusion() {
    if (this.confusion) {
      this.bodyContainer.remove(this.confusion, true)
      this.confusion = undefined
    }
  }

  addParalysis() {
    if (!this.paralysis) {
      this.paralysis = this.scene.add
        .sprite(0, -30, "status", "PARALYSIS/000.png")
        .setScale(2)
      this.paralysis.anims.play("PARALYSIS")
      this.addBodyAttachment(this.paralysis)
    }
  }

  removeParalysis() {
    if (this.paralysis) {
      this.bodyContainer.remove(this.paralysis, true)
      this.paralysis = undefined
    }
  }

  addPokerus() {
    if (!this.pokerus) {
      this.pokerus = this.scene.add
        .sprite(0, -50, "status", "POKERUS/000.png")
        .setScale(2)
      this.pokerus.anims.play("POKERUS")
      this.addBodyAttachment(this.pokerus)
    }
  }

  removePokerus() {
    if (this.pokerus) {
      this.bodyContainer.remove(this.pokerus, true)
      this.pokerus = undefined
    }
  }

  addPossessed() {
    if (!this.possessed) {
      this.possessed = this.scene.add
        .sprite(-16, -24, "status", "POSSESSED/000.png")
        .setScale(2)
      this.possessed.anims.play("POSSESSED")
      this.sprite.setTint(0xff50ff)
      this.addBodyAttachment(this.possessed)
      //this.bringToTop(this.sprite)
    }
  }

  removePossessed() {
    if (this.possessed) {
      this.sprite.clearTint()
      this.bodyContainer.remove(this.possessed, true)
      this.possessed = undefined
    }
  }

  addLocked() {
    if (!this.locked) {
      this.locked = this.scene.add
        .sprite(0, -30, "status", "LOCKED/000.png")
        .setScale(2)
      this.locked.anims.play("LOCKED")
      this.addBodyAttachment(this.locked)
    }
  }

  removeLocked() {
    if (this.locked) {
      this.bodyContainer.remove(this.locked, true)
      this.locked = undefined
    }
  }

  addBlinded() {
    if (!this.blinded) {
      this.blinded = this.scene.add
        .sprite(0, -30, "status", "BLINDED/000.png")
        .setScale(3)
      this.blinded.anims.play("BLINDED")
      this.addBodyAttachment(this.blinded)
    }
  }

  removeBlinded() {
    if (this.blinded) {
      this.bodyContainer.remove(this.blinded, true)
      this.blinded = undefined
    }
  }

  addArmorReduction() {
    if (!this.armorReduction) {
      this.armorReduction = this.scene.add
        .sprite(0, -40, "status", "ARMOR_BREAK/000.png")
        .setScale(2)
      this.armorReduction.anims.play("ARMOR_BREAK")
      this.addBodyAttachment(this.armorReduction)
    }
  }

  removeArmorReduction() {
    if (this.armorReduction) {
      this.bodyContainer.remove(this.armorReduction, true)
      this.armorReduction = undefined
    }
  }

  addCharm() {
    if (!this.charm) {
      this.charm = this.scene.add
        .sprite(0, -40, "status", "CHARM/000.png")
        .setScale(2)
      this.charm.anims.play("CHARM")
      this.addBodyAttachment(this.charm)
    }
  }

  removeCharm() {
    if (this.charm) {
      this.bodyContainer.remove(this.charm, true)
      this.charm = undefined
    }
  }

  addFlinch() {
    if (!this.flinch) {
      this.flinch = this.scene.add
        .sprite(0, -40, "status", "FLINCH/000.png")
        .setScale(2)
      this.flinch.anims.play("FLINCH")
      this.addBodyAttachment(this.flinch)
    }
  }

  removeFlinch() {
    if (this.flinch) {
      this.bodyContainer.remove(this.flinch, true)
      this.flinch = undefined
    }
  }

  addCurse() {
    if (!this.curse) {
      this.curse = this.scene.add
        .sprite(0, -65, "status", "CURSE/000.png")
        .setScale(1.5)
      this.curse.anims.play("CURSE")
      this.addBodyAttachment(this.curse)
    }
  }

  removeCurse() {
    if (this.curse) {
      this.bodyContainer.remove(this.curse, true)
      this.curse = undefined
    }
  }

  addCurseVulnerability() {
    if (!this.curseVulnerability) {
      this.curseVulnerability = this.scene.add
        .sprite(0, 15, "abilities", "CURSE_OF_VULNERABILITY/000.png")
        .setScale(1)
      this.curseVulnerability.anims.play("CURSE_OF_VULNERABILITY")
      this.addBodyAttachment(this.curseVulnerability)
    }
  }

  addCurseWeakness() {
    if (!this.curseWeakness) {
      this.curseWeakness = this.scene.add
        .sprite(-30, -15, "abilities", "CURSE_OF_WEAKNESS/000.png")
        .setScale(1)
      this.curseWeakness.anims.play("CURSE_OF_WEAKNESS")
      this.addBodyAttachment(this.curseWeakness)
    }
  }

  addCurseTorment() {
    if (!this.curseTorment) {
      this.curseTorment = this.scene.add
        .sprite(30, -15, "abilities", "CURSE_OF_TORMENT/000.png")
        .setScale(1)
      this.curseTorment.anims.play("CURSE_OF_TORMENT")
      this.addBodyAttachment(this.curseTorment)
    }
  }

  addCurseFate() {
    if (!this.curseFate) {
      this.curseFate = this.scene.add
        .sprite(0, -45, "abilities", "CURSE_OF_FATE/000.png")
        .setScale(1)
      this.curseFate.anims.play("CURSE_OF_FATE")
      this.addBodyAttachment(this.curseFate)
    }
  }

  addPoison(stacks: number) {
    const poisonTexture = stacks >= 3 ? "POISON_BADLY" : "POISON"
    if (!this.poison) {
      this.poison = this.scene.add
        .sprite(0, -30, "status", `${poisonTexture}/000.png`)
        .setScale(2)
      this.poison.anims.play(poisonTexture)
      this.addBodyAttachment(this.poison)
    } else if (this.poison.anims.currentAnim?.key !== poisonTexture) {
      this.poison.setTexture("status", `${poisonTexture}/000.png`)
      this.poison.anims.play(poisonTexture)
    }
  }

  removePoison() {
    if (this.poison) {
      this.bodyContainer.remove(this.poison, true)
      this.poison = undefined
    }
  }

  addProtect() {
    if (!this.protect) {
      this.protect = this.scene.add
        .sprite(0, -30, "status", "PROTECT/000.png")
        .setScale(2)
      this.protect.anims.play("PROTECT")
      this.addBodyAttachment(this.protect)
    }
  }

  removeProtect() {
    if (this.protect) {
      this.bodyContainer.remove(this.protect, true)
      this.protect = undefined
    }
  }

  skydiveUp() {
    if (!this.skydiving) {
      // animation where pokemon is flying up out of the screen for a screen dive animation. Should take <= 500 milliseconds
      this.skydiving = true
      this.moveManager.setSpeed(1000)
      this.moveManager.moveTo(this.x, -100)
    }
  }

  skydiveDown() {
    if (this.skydiving) {
      // animation after a skydiving attack where pokemon moves from its target cell to its final reserved adjacent cell
      const landingCoordinates = transformEntityCoordinates(
        this.targetX ?? this.positionX,
        this.targetY ?? this.positionY,
        this.flip
      )
      const finalCoordinates = transformEntityCoordinates(
        this.positionX,
        this.positionY,
        this.flip
      )

      this.x = landingCoordinates[0]
      this.y = landingCoordinates[1]
      this.moveManager.setSpeed(1000)
      this.moveManager.moveTo(finalCoordinates[0], finalCoordinates[1])
      this.skydiving = false
    }
  }

  addResurrection() {
    if (!this.resurrection) {
      this.resurrection = this.scene.add
        .sprite(0, -45, "status", "RESURRECTION/000.png")
        .setScale(2)
      this.resurrection.anims.play("RESURRECTION")
      this.addBodyAttachment(this.resurrection)
    }
  }

  removeResurrection() {
    if (this.resurrection) {
      this.bodyContainer.remove(this.resurrection, true)
      this.resurrection = undefined
    }
  }

  addSafeguard() {
    if (!this.safeguard) {
      this.safeguard = this.scene.add
        .sprite(0, -40, "status", "SAFEGUARD/000.png")
        .setScale(2)
      this.safeguard.anims.play("SAFEGUARD")
      this.addBodyAttachment(this.safeguard)
    }
  }

  removeSafeguard() {
    if (this.safeguard) {
      this.bodyContainer.remove(this.safeguard, true)
      this.safeguard = undefined
    }
  }

  addReflectShieldAnim(colorVariation = 0xffffff) {
    if (!this.reflectShield) {
      this.reflectShield = this.scene.add
        .sprite(0, -5, "abilities", `${Ability.REFLECT}/000.png`)
        .setScale(2)
        .setTint(colorVariation)
      this.reflectShield.anims.play(Ability.REFLECT)
      this.addBodyAttachment(this.reflectShield)
    }
  }

  removeReflectShieldAnim() {
    if (this.reflectShield) {
      this.bodyContainer.remove(this.reflectShield, true)
      this.reflectShield = undefined
    }
  }

  addLight() {
    if (this.light) return
    this.light = this.scene.add
      .sprite(0, 0, "abilities", "LIGHT_CELL/000.png")
      .setScale(1.5, 1.5)
      .setDepth(DEPTH.LIGHT_CELL)
    this.light.anims.play("LIGHT_CELL")
    this.add(this.light)
    this.sendToBack(this.light)
  }

  removeLight() {
    if (this.light) {
      this.remove(this.light, true)
      this.light = undefined
    }
  }

  addElectricField() {
    if (!this.electricField) {
      this.electricField = this.scene.add
        .sprite(3, 3, "status", "ELECTRIC_FIELD/000.png")
        .setDepth(DEPTH.BOARD_EFFECT_GROUND_LEVEL)
        .setScale(1)
      this.electricField.anims.play("ELECTRIC_FIELD")
      this.add(this.electricField)
      this.bringToTop(this.sprite)
    }
  }

  removeElectricField() {
    if (this.electricField) {
      this.remove(this.electricField, true)
      this.electricField = undefined
    }
  }

  addGrassField() {
    if (!this.grassField) {
      this.grassField = this.scene.add
        .sprite(0, 10, "abilities", "GRASSY_FIELD/000.png")
        .setDepth(DEPTH.BOARD_EFFECT_GROUND_LEVEL)
        .setScale(2)
      this.scene.add.existing(this.grassField)
      this.grassField.anims.play("GRASSY_FIELD")
      this.add(this.grassField)
      this.bringToTop(this.sprite)
    }
  }

  removeGrassField() {
    if (this.grassField) {
      this.remove(this.grassField, true)
      this.grassField = undefined
    }
  }

  addFairyField() {
    if (!this.fairyField) {
      this.fairyField = this.scene.add
        .sprite(0, 10, "status", "FAIRY_FIELD/000.png")
        .setDepth(DEPTH.BOARD_EFFECT_GROUND_LEVEL)
        .setScale(1.5)
      this.fairyField.anims.play("FAIRY_FIELD")
      this.add(this.fairyField)
      this.bringToTop(this.sprite)
    }
  }

  removeFairyField() {
    if (this.fairyField) {
      this.remove(this.fairyField, true)
      this.fairyField = undefined
    }
  }

  addPsychicField() {
    if (!this.psychicField) {
      this.psychicField = this.scene.add
        .sprite(0, 10, "status", "PSYCHIC_FIELD/000.png")
        .setDepth(DEPTH.BOARD_EFFECT_GROUND_LEVEL)
        .setScale(1)
      this.psychicField.anims.play("PSYCHIC_FIELD")
      this.add(this.psychicField)
      this.bringToTop(this.sprite)
    }
  }

  removePsychicField() {
    if (this.psychicField) {
      this.remove(this.psychicField, true)
      this.psychicField = undefined
    }
  }

  addRageEffect() {
    this.sprite.setTint(0xff0000)
  }

  addTarShotEffect() {
    this.sprite.setTint(0x505050)
  }

  addBalmMushroomEffect() {
    let i = 0
    const hsv = Phaser.Display.Color.HSVColorWheel(0.7, 1)
    const updateBalmMushroomEffect = () => {
      const top = hsv[i].color
      const bottom = hsv[359 - i].color
      this.sprite.setTint(top, top, bottom, bottom)
      i = (i + 1) % 360
    }
    this.scene.events.on("update", updateBalmMushroomEffect)
    this.sprite.once("destroy", () => {
      this.scene.events.off("update", updateBalmMushroomEffect)
    })
  }

  getStellarParticleColors() {
    const synergies =
      this.scene && isGameScene(this.scene)
        ? this.scene.room?.state.players.get(this.playerId)?.synergies
        : undefined
    const activeSynergies: Synergy[] = []
    synergies?.forEach((value, synergy) => {
      if (
        value >= SynergyTiersThresholds[synergy][0] &&
        synergy !== Synergy.STELLAR
      ) {
        activeSynergies.push(synergy)
      }
    })
    if (!activeSynergies?.length) {
      return [Number.parseInt(SYNERGY_COLORS[Synergy.STELLAR].slice(1), 16)]
    }
    return activeSynergies.map((synergy) =>
      Number.parseInt(SYNERGY_COLORS[synergy].slice(1), 16)
    )
  }

  addStellarEffect() {
    if (this.stellarParticles) return
    let i = 0
    const particleColors = this.getStellarParticleColors()
    let particleColorKey = particleColors.join(",")
    const hsv = Phaser.Display.Color.HSVColorWheel(0.3, 1)
    const updateStellarEffect = () => {
      const top = hsv[i].color
      const bottom = hsv[359 - i].color
      this.sprite.setTint(top, top, bottom, bottom)
      i = (i + 1) % 360
      const colors = this.getStellarParticleColors()
      const colorKey = colors.join(",")
      if (colorKey !== particleColorKey) {
        particleColors.splice(0, particleColors.length, ...colors)
        particleColorKey = colorKey
      }
    }
    this.scene.events.on("update", updateStellarEffect)
    this.sprite.once("destroy", () => {
      this.scene.events.off("update", updateStellarEffect)
    })
    this.sprite.once("remove-stellar", () => {
      this.scene.events.off("update", updateStellarEffect)
    })
    this.sprite.enableFilters()
    this.sprite.filters?.internal.addGlow(0xffffff, 2, 0, 0.4)
    if (!this.stellarParticles) {
      generateStellarParticleTexture(this.scene)
      this.stellarParticles = this.scene.add.particles(
        0,
        0,
        STELLAR_PARTICLE_TEXTURE,
        {
          x: { min: -24, max: 24 },
          y: { min: -5, max: 20 },
          speedX: { min: -8, max: 8 },
          speedY: { min: -50, max: -30 },
          lifespan: { min: 900, max: 1500 },
          alpha: { start: 1, end: 0.5 },
          scale: { start: 0.5, end: 0.15 },
          rotate: { min: 0, max: 360 },
          frequency: 130,
          maxAliveParticles: 18,
          tint: particleColors
        }
      )
      this.stellarParticles.setDepth(DEPTH.BOARD_EFFECT_AIR_LEVEL)
      this.addAt(this.stellarParticles, this.getIndex(this.sprite) + 1)
    }
  }

  removeStellarEffect() {
    this.sprite.emit("remove-stellar")
    if (this.stellarParticles) {
      this.remove(this.stellarParticles, true)
      delete this.stellarParticles
    }
  }

  removeRageEffect() {
    if (this.pokemon.items.has(Item.BERSERK_GENE)) {
      this.changeSkinColor(Item.BERSERK_GENE)
    } else if (this.pokemon.items.has(Item.DIRE_HIT)) {
      this.changeSkinColor(Item.DIRE_HIT)
    } else {
      this.removeSkinColorChange()
    }
  }

  changeSkinColor(item: Item) {
    if (item === Item.BERSERK_GENE) this.sprite.setTint(0x00ff00)
    else if (item === Item.DIRE_HIT) {
      const randomColor = Phaser.Display.Color.RandomRGB(128, 255).color
      this.sprite.setTint(randomColor)
    }
  }

  removeSkinColorChange() {
    this.sprite.clearTint()
  }

  addFloatingAnimation() {
    this.floatingTween = this.scene.tweens.add({
      targets: this.sprite,
      y: { from: this.sprite.y - 10, to: this.sprite.y - 20 },
      duration: 500,
      ease: "Sine.easeInOut",
      yoyo: true,
      repeat: -1
    })
  }

  removeFloatingAnimation() {
    if (this.floatingTween) {
      this.floatingTween.stop()
      this.floatingTween = undefined
    }
  }

  displayBoost(stat: Stat, debug?: boolean) {
    displayBoost(this, stat, 0, 0, debug)
  }

  drawSpeechBubble(emoteAvatar: string, isOpponent: boolean) {
    this.emoteBubble = new EmoteBubble(this.scene, emoteAvatar, isOpponent)
    this.add(this.emoteBubble)

    const x = isOpponent ? -40 : +40
    const y = isOpponent ? +100 : -120
    this.emoteBubble.setPosition(x, y)

    setTimeout(() => {
      if (this.emoteBubble) {
        this.emoteBubble.destroy()
        this.emoteBubble = null
      }
    }, 3000)
  }

  addCookingPot() {
    if (!this.cookingPot) {
      this.cookingPot = this.scene.add
        .sprite(-2, 20, "cooking_pot")
        .setScale(0.3)
      this.cookingPot.setDepth(DEPTH.POKEMON_ITEM)
      this.add(this.cookingPot)
    }
  }
}

export const isEntity = (
  pokemon: IPokemon | IPokemonEntity | Pkm | null | undefined
): pokemon is IPokemonEntity => {
  return pokemon != null && typeof pokemon === "object" && "status" in pokemon
}

const lazyLoadingRequests = {}

export function loadCompressedAtlas(
  scene: Phaser.Scene,
  index: string
): Promise<void> {
  if (index in lazyLoadingRequests) {
    return lazyLoadingRequests[index]
  }
  lazyLoadingRequests[index] = new Promise((resolve) => {
    const onError = (file: Phaser.Loader.File) => {
      if (file.key !== `pokemon-atlas-${index}` && file.key !== index) return
      scene.load.off("loaderror", onError)
      delete lazyLoadingRequests[index]
      resolve(index)
    }
    scene.load.on("loaderror", onError)
    scene.load.once(
      `filecomplete-json-pokemon-atlas-${index}`,
      (key, type, data) => {
        const image = data.i

        function traverse(obj: any, path: string, frames) {
          if (Array.isArray(obj)) {
            const [
              sourceSizew,
              sourceSizeh,
              spriteSourceSizex,
              spriteSourceSizey,
              spriteSourceSizew,
              spriteSourceSizeh,
              framex,
              framey,
              framew,
              frameh
            ] = obj
            frames.push({
              filename: path,
              rotated: false,
              trimmed: true,
              sourceSize: {
                w: sourceSizew,
                h: sourceSizeh
              },
              spriteSourceSize: {
                x: spriteSourceSizex,
                y: spriteSourceSizey,
                w: spriteSourceSizew,
                h: spriteSourceSizeh
              },
              frame: {
                x: framex,
                y: framey,
                w: framew,
                h: frameh
              }
            })
          } else if (obj instanceof Object) {
            for (const key in obj) {
              traverse(obj[key], path ? path + "/" + key : key, frames)
            }
          }
        }
        const frames = []

        traverse(data.a, "", frames)

        const multiatlas = {
          textures: [
            {
              image: `${image}?v=${pkg.assetsVersion}`,
              format: "RGBA8888",
              size: {
                w: data.s[0],
                h: data.s[1]
              },
              scale: data.s[2] ?? 1,
              frames
            }
          ]
        }

        const index = image.replace(".png", "")

        scene.textures.once(`addtexture-${index}`, () => {
          scene.load.off("loaderror", onError)
          delete lazyLoadingRequests[index]
          resolve(index)
        })
        // @ts-expect-error: there is an error in phaser types, the second parameter can be an object
        scene.load.multiatlas(index, multiatlas, "/assets/pokemons").start()
      }
    )
    scene.load
      .json(
        `pokemon-atlas-${index}`,
        `/assets/pokemons/${index}.json?v=${pkg.assetsVersion}`
      )
      .start()
  })
  return lazyLoadingRequests[index]
}
