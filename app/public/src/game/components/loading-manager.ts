import { t } from "i18next"
import type { GameObjects } from "phaser"
import Phaser from "phaser"
import pkg from "../../../../../package.json"
import { MusicByTownEncounter, RegionDetails } from "../../../../config"
import { getMusicAlt } from "../../../../config/game/music"
import type Player from "../../../../models/colyseus-models/player"
import { getPkmWithCustom } from "../../../../models/colyseus-models/pokemon-customs"
import { DungeonMusic, type DungeonPMDO } from "../../../../types/enum/Dungeon"
import { EnvironmentalEffects } from "../../../../types/enum/Effect"
import { PkmIndex } from "../../../../types/enum/Pokemon"
import { getPortraitSrc } from "../../../../utils/avatar"
import { schemaValues } from "../../../../utils/schemas"
import atlas from "../../assets/atlas.json"
import { preloadMusic } from "../../pages/utils/audio"
import GameScene from "../scenes/game-scene"
import { COMBAT_FONT, CRIT_ICON } from "./damage-number"
import { loadCompressedAtlas } from "./pokemon-sprite"

export default class LoadingManager {
  scene: Phaser.Scene
  loadingBar: GameObjects.Container | null = null
  statusMessage: string
  preloadingPromise: Promise<void>

  constructor(scene: Phaser.Scene) {
    this.scene = scene
    this.statusMessage = t("loading")

    this.scene.load.on("fileprogress", (file, percentComplete) => {
      this.statusMessage = t("loading_asset") + " " + file.key
    })

    this.scene.load.on("complete", () => {
      this.statusMessage = t("loading_complete")
    })

    let active = true
    let postloadTimeout: ReturnType<typeof setTimeout> | undefined
    const cancelPostload = () => {
      active = false
      clearTimeout(postloadTimeout)
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, cancelPostload)
      scene.events.off(Phaser.Scenes.Events.DESTROY, cancelPostload)
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cancelPostload)
    scene.events.once(Phaser.Scenes.Events.DESTROY, cancelPostload)

    this.preloadingPromise = this.preload()
    this.preloadingPromise.then(() => {
      if (active) postloadTimeout = setTimeout(() => this.postload(), 5000)
    })
  }

  async preload() {
    const scene = this.scene
    scene.load.xhr.timeout = 5000 // help avoiding failed loading of assets when server is overloaded

    scene.load.image(
      "town_tileset",
      `/assets/tilesets/Town/tileset.png?v=${pkg.assetsVersion}`
    )
    scene.load.tilemapTiledJSON(
      "town",
      `/assets/tilesets/Town/town.json?v=${pkg.assetsVersion}`
    )
    preloadMusic(scene, getMusicAlt(DungeonMusic.TREASURE_TOWN_STAGE_0))
    preloadMusic(scene, getMusicAlt(DungeonMusic.TREASURE_TOWN_STAGE_10))
    preloadMusic(scene, getMusicAlt(DungeonMusic.TREASURE_TOWN_STAGE_20))

    scene.load.image("rain", "/assets/environment/rain.png")
    scene.load.image("sand", "/assets/environment/sand.png")
    scene.load.image("wind", "/assets/environment/wind.png")
    scene.load.image("smog", "/assets/environment/smog.png")
    scene.load.image("fog", "/assets/environment/fog.png")
    scene.load.image("sun", "/assets/environment/sun.png")
    scene.load.image("clouds", "/assets/environment/clouds.png")
    scene.load.image("distort", "/assets/environment/noise.png")
    scene.load.image("cooking_pot", "/assets/environment/cooking_pot.png")
    loadMultiAtlas(
      scene,
      "snowflakes",
      "/assets/environment/snowflakes.json",
      "/assets/environment/"
    )

    scene.load.svg("money", "/assets/icons/money.svg", {
      width: 36,
      height: 36
    })
    scene.load.image(CRIT_ICON, "/assets/icons/CRIT_POWER.png")
    scene.load.font(COMBAT_FONT, "/assets/ui/Jost-VF.ttf", "truetype", {
      weight: "800"
    })
    scene.load.image("arrowDown", "/assets/ui/arrowDown.png")

    // icons for the damage numbers board effects put on screen.
    // load.svg and not load.image, otherwise the tint fills an opaque box instead of the shape
    for (const effect of EnvironmentalEffects) {
      scene.load.svg(
        `effect-${effect}`,
        `/assets/icons/effects/${effect}.svg`,
        {
          width: 32,
          height: 32
        }
      )
    }

    scene.load.spritesheet({
      key: "cell",
      url: "/assets/ui/cell.png",
      frameConfig: {
        frameWidth: 64,
        frameHeight: 64,
        startFrame: 0,
        endFrame: 23
      }
    })

    scene.load.spritesheet({
      key: "board_cell",
      url: "/assets/ui/board_cell.png",
      frameConfig: {
        frameWidth: 32,
        frameHeight: 32,
        startFrame: 0,
        endFrame: 1
      }
    })

    for (const pack in atlas.packs) {
      const parent = pack.includes("/")
        ? `${pack.slice(0, pack.lastIndexOf("/"))}/`
        : ""
      loadMultiAtlas(
        scene,
        atlas.packs[pack].name,
        `/assets/${parent}${atlas.packs[pack].name}.json?v=${pkg.assetsVersion}`,
        `/assets/${parent}`
      )
    }

    loadEnvironmentMultiAtlas(this.scene)

    if (scene instanceof GameScene) {
      const players = schemaValues(scene.room?.state.players!)
      const player = scene.getPlayerToSpectate()! // must match what startGame plays, or the music isn't preloaded
      await scene.preloadMaps(
        players
          .map((p) => p.map)
          .filter<DungeonPMDO>((map): map is DungeonPMDO => map !== "town")
      )
      preloadMusic(scene, RegionDetails[player.map].music)
      preloadPortraits(this.scene, player)
    }

    // load missingno as default pokemon texture if not found
    loadCompressedAtlas(scene, "0000")

    if (scene instanceof GameScene) {
      await new Promise<void>((resolve) => {
        // start another Phaser loading queue after the fetch requests of preloadMaps have been awaited
        scene.load.once("complete", () => resolve())
        scene.load.start()
      })
    }
  }

  async postload() {
    // those files can be loaded in the background after game start
    const scene = this.scene
    Object.values(MusicByTownEncounter).forEach((encounterMusic) => {
      preloadMusic(scene, encounterMusic)
    })
  }
}

// phaser's duplicate-key check covers only the multiatlas json file, and the texture files it
// references are queued on the fly; a replay seek re-running preload would re-download every
// texture and error re-adding it
function loadMultiAtlas(
  scene: Phaser.Scene,
  key: string,
  url: string,
  path: string
) {
  if (scene.textures.exists(key)) return
  // the texture urls come from inside the json, so the version is added to them here
  scene.load.once(
    `filecomplete-json-multiatlas-${key}`,
    (_key, _type, data) => {
      for (const texture of data.textures) {
        texture.image += `?v=${pkg.assetsVersion}`
      }
      scene.cache.json.remove(`multiatlas-${key}`)
      scene.load.multiatlas(key, data, path)
    }
  )
  scene.load.json(`multiatlas-${key}`, `${url}?v=${pkg.assetsVersion}`)
}

export function loadEnvironmentMultiAtlas(scene: Phaser.Scene) {
  loadMultiAtlas(
    scene,
    "portal",
    "/assets/environment/portal.json",
    "/assets/environment/"
  )
  loadMultiAtlas(
    scene,
    "chest",
    "/assets/environment/chest.json",
    "/assets/environment/"
  )
  loadMultiAtlas(
    scene,
    "shine",
    "/assets/environment/shine.json",
    "/assets/environment/"
  )
  loadMultiAtlas(
    scene,
    "berry_trees",
    "/assets/environment/berry_trees.json",
    "/assets/environment/"
  )
  loadMultiAtlas(
    scene,
    "flower_pots",
    "/assets/environment/flower_pots.json",
    "/assets/environment/"
  )
  loadMultiAtlas(
    scene,
    "ground_holes",
    "/assets/environment/ground_holes.json",
    "/assets/environment/"
  )
  loadMultiAtlas(
    scene,
    "loading_pokeball",
    "/assets/environment/loading_pokeball.json",
    "/assets/environment/"
  )
  loadMultiAtlas(
    scene,
    "training_bag",
    "/assets/environment/training_bag.json",
    "/assets/environment/"
  )
}

export function preloadPortraits(scene: Phaser.Scene, player: Player) {
  Object.values(PkmIndex).forEach((index) => {
    const pokemonCustom = getPkmWithCustom(index, player.pokemonCustoms)
    scene.load.image(
      `portrait-${index}`,
      getPortraitSrc(index, pokemonCustom.shiny, pokemonCustom.emotion)
    )
  })
}
