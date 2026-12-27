import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  downloadReplay,
  getActiveGameRoom,
  getStoredReplayInfo
} from "../../../game/recorder"
import { useAppSelector } from "../../../hooks"
import { preference } from "../../../preferences"
import { cc } from "../../utils/jsx"

// "Download replay" button on the after-game screen; uses the game room the recorder retains (rooms.game is
// cleared at game end), so the just-played match is still downloadable. gated on the stored frame count, shown only for a non-empty capture
export default function RecorderEndGame() {
  const { t } = useTranslation()
  const uid = useAppSelector((s) => s.network.uid)
  const room = getActiveGameRoom()
  const roomId = room?.roomId
  const [info, setInfo] = useState<{ frames: number; ms: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    const refresh = () =>
      getStoredReplayInfo(room ?? undefined)
        .then((i) => alive && setInfo(i))
        .catch(() => {})
    refresh()
    const id = setInterval(refresh, 1500) // converge as the last frames flush
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [roomId])

  if (!room || !info || info.frames === 0) return null

  return (
    <span className="recorder-endgame">
      <button
        className={cc("bubbly dark", busy ? "loading" : "")}
        disabled={busy}
        onClick={() => {
          // downloadReplay drains OPFS + reads the file; surface a failure, not a silent no-op
          setFailed(false)
          const compress = preference("compressReplayDownloads")
          // busy only if this download packs: even a few ms of busy paints a disabled frame
          if (compress) setBusy(true)
          downloadReplay(room, uid, compress)
            .catch(() => setFailed(true))
            .finally(() => {
              if (compress) setBusy(false)
            })
        }}
      >
        ⬇ {t("replay.endgame.download")}
      </button>
      {failed && (
        <p className="recorder-endgame-error">
          {t("replay.endgame.download_failed")}
        </p>
      )}
    </span>
  )
}
