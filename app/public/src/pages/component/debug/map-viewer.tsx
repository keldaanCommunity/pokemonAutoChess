import Phaser from "phaser"
import MoveToPlugin from "phaser4-rex-plugins/plugins/moveto-plugin"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { BackgroundAdjust } from "../../../../../config/maps/regions"
import { DungeonPMDO } from "../../../../../types/enum/Dungeon"
import { Weather } from "../../../../../types/enum/Weather"
import { DebugScene } from "../../../game/scenes/debug-scene"
import "./debug-scene.css"

export default function MapViewerContainer() {
  const gameRef = useRef<Phaser.Game>(null)
  const debugScene = useRef<DebugScene>(null)
  const { t } = useTranslation()

  const width = 1950
  const height = 1000

  const initialized = useRef<boolean>(false)
  const [loaded, setLoaded] = useState<boolean>(false)

  const [statusMessage, setStatusMessage] = useState<string>("")
  const maps = Object.values(DungeonPMDO)
  const [map, setMap] = useState<DungeonPMDO | "town">("town")

  const [colorFilter, setColorFilter] = useState({
    red: 255,
    green: 255,
    blue: 255,
    alpha: 0
  })

  const [backgroundAdjust, setBackgroundAdjust] = useState<
    Required<BackgroundAdjust>
  >({ brightness: 1, saturation: 1 })
  const [copied, setCopied] = useState(false)

  // load the values saved in RegionDetails for the current map
  const syncBackgroundAdjust = useCallback(() => {
    const saved = debugScene.current?.backgroundAdjust
    if (saved) setBackgroundAdjust({ ...saved })
  }, [])

  const updateBackgroundAdjust = (adjust: Required<BackgroundAdjust>) => {
    setBackgroundAdjust(adjust)
    setCopied(false)
    debugScene.current?.setBackgroundAdjust(adjust)
  }

  const backgroundAdjustSnippet = `backgroundAdjust: { brightness: ${backgroundAdjust.brightness}, saturation: ${backgroundAdjust.saturation} }`

  const onProgress = () =>
    setStatusMessage(debugScene?.current?.loadingManager?.statusMessage ?? "")

  const onComplete = useCallback(() => {
    setStatusMessage("Loading map...")
    debugScene.current?.updateMap(map).then(() => {
      setLoaded(true)
      syncBackgroundAdjust()
    })
  }, [map, syncBackgroundAdjust])

  useEffect(() => {
    if (!initialized.current) {
      initialized.current = true
      debugScene.current = new DebugScene(height, width, onProgress, onComplete)

      gameRef.current = new Phaser.Game({
        type: Phaser.AUTO,
        parent: "debug-scene",
        pixelArt: true,
        width,
        height,
        scale: { mode: Phaser.Scale.FIT },
        dom: {
          createContainer: true
        },
        disableContextMenu: true,
        scene: [debugScene.current],
        backgroundColor: "var(--color-bg-primary)",
        plugins: {
          global: [
            {
              key: "rexMoveTo",
              plugin: MoveToPlugin,
              start: true
            }
          ]
        }
      })
    }
  }, [height, initialized, onComplete, width])

  useEffect(() => {
    if (initialized.current === true && loaded === true) {
      debugScene.current?.updateMap(map).then(syncBackgroundAdjust)
    }
  }, [map])

  useEffect(() => {
    if (initialized.current === true && loaded === true) {
      debugScene.current?.updateColorFilter(colorFilter)
    }
  }, [colorFilter])

  return (
    <div id="debug-scene" className="map-viewer">
      {!loaded && <p id="status-message">{statusMessage}</p>}
      <div id="debug-scene-controls">
        <select
          onChange={(event) =>
            setMap(event?.target.value as DungeonPMDO | "town")
          }
        >
          <option key="town" value="town">
            Treasure Town
          </option>
          {maps.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <select
          onChange={(e) => {
            debugScene.current?.setWeather(
              e.target.value as Weather | "dawn" | "sunset" | "nighttime"
            )
          }}
        >
          <option value="dawn">Dawn (Stage 0)</option>
          <option value="sunset">Sunset (Stage 20)</option>
          <option value="nighttime">Town at Night (Stage 21+)</option>
          {Object.values(Weather).map((weather) => (
            <option key={weather} value={weather}>
              {t(`weather.${weather}`)}
            </option>
          ))}
        </select>

        <details open={map !== "town"}>
          <summary>Background adjust</summary>
          <label>
            Brightness {backgroundAdjust.brightness.toFixed(2)}{" "}
            <input
              type="range"
              min="0.5"
              max="1.2"
              step="0.01"
              disabled={map === "town"}
              value={backgroundAdjust.brightness}
              onChange={(e) =>
                updateBackgroundAdjust({
                  ...backgroundAdjust,
                  brightness: +e.target.value
                })
              }
            />
          </label>
          <label>
            Saturation {backgroundAdjust.saturation.toFixed(2)}{" "}
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.01"
              disabled={map === "town"}
              value={backgroundAdjust.saturation}
              onChange={(e) =>
                updateBackgroundAdjust({
                  ...backgroundAdjust,
                  saturation: +e.target.value
                })
              }
            />
          </label>
          <div>
            <button
              className="bubbly"
              disabled={map === "town"}
              onClick={() =>
                updateBackgroundAdjust({ brightness: 1, saturation: 1 })
              }
            >
              Reset
            </button>
            <button
              className="bubbly"
              disabled={map === "town"}
              onClick={() => {
                const saved = debugScene.current?.savedBackgroundAdjust()
                if (saved) updateBackgroundAdjust(saved)
              }}
            >
              Saved value
            </button>
            <button
              className="bubbly"
              disabled={map === "town"}
              onClick={() =>
                navigator.clipboard
                  .writeText(backgroundAdjustSnippet)
                  .then(() => setCopied(true))
              }
            >
              {copied ? "Copied!" : "Copy for regions.ts"}
            </button>
          </div>
          <code>{backgroundAdjustSnippet}</code>
        </details>

        <details>
          <summary>Color filter</summary>
          <label>
            Red {colorFilter.red}{" "}
            <input
              type="range"
              min="0"
              max="255"
              value={colorFilter.red}
              onChange={(e) =>
                setColorFilter({ ...colorFilter, red: +e.target.value })
              }
            />
          </label>
          <label>
            Green {colorFilter.green}{" "}
            <input
              type="range"
              min="0"
              max="255"
              value={colorFilter.green}
              onChange={(e) =>
                setColorFilter({ ...colorFilter, green: +e.target.value })
              }
            />
          </label>
          <label>
            Blue {colorFilter.blue}{" "}
            <input
              type="range"
              min="0"
              max="255"
              value={colorFilter.blue}
              onChange={(e) =>
                setColorFilter({ ...colorFilter, blue: +e.target.value })
              }
            />
          </label>
          <label>
            Alpha {colorFilter.alpha}{" "}
            <input
              type="range"
              min="0"
              max="100"
              value={colorFilter.alpha}
              onChange={(e) =>
                setColorFilter({ ...colorFilter, alpha: +e.target.value })
              }
            />
          </label>
        </details>
      </div>
    </div>
  )
}
