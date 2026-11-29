import { CircularProgressbarWithChildren } from "react-circular-progressbar"
import ReactDOM from "react-dom"
import { Tooltip } from "react-tooltip"
import type { IPlayer } from "../../../../../types"
import { getAvatarSrc } from "../../../../../utils/avatar"
import { DEPTH } from "../../../game/depths"
import { useAppSelector } from "../../../hooks"
import { cc } from "../../utils/jsx"
import GamePlayerDetail from "./game-player-detail"

import "react-circular-progressbar/dist/styles.css"
import "./game-player.css"

export default function GamePlayer(props: {
  player: IPlayer
  click: (id: string) => void
  index: number
  teamColor?: string
}) {
  const spectatedPlayerId = useAppSelector(
    (state) => state.game.playerIdSpectated
  )
  const connectedPlayerId = useAppSelector((state) => state.network.uid)

  function playerClick() {
    if (spectatedPlayerId !== props.player.id) {
      props.click(props.player.id)
    }
  }

  return (
    <div className="game-player-wrapper">
      <div
        style={{
          top: `${1 + props.index * 12.5}%`,
          backgroundImage: `url('${getAvatarSrc(props.player.avatar)}')`,
          zIndex: DEPTH.PLAYER_ICON
        }}
        className={cc("game-player", {
          spectated: spectatedPlayerId === props.player.id,
          self: connectedPlayerId === props.player.id,
          dead: props.player.life <= 0
        })}
        onClick={playerClick}
        data-tooltip-id={"detail-" + props.player.id}
      >
        <CircularProgressbarWithChildren
          value={props.player.life}
          styles={{ path: { stroke: props.teamColor } }}
        />
        <div className="my-container life-text">{props.player.life}</div>
      </div>
      {ReactDOM.createPortal(
        <Tooltip
          id={"detail-" + props.player.id}
          className="custom-theme-tooltip"
          place="left"
          data-tooltip-offset={{ left: 30, bottom: props.index === 0 ? 50 : 0 }}
          style={{ zIndex: DEPTH.TOOLTIP }}
        >
          <GamePlayerDetail player={props.player} />
        </Tooltip>,
        document.body
      )}
    </div>
  )
}
