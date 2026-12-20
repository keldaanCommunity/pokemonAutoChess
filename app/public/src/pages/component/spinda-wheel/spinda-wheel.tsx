import { useEffect, useMemo, useRef, useState } from "react"
import {
  SPINDA_WHEEL,
  type SpindaWheelZone
} from "../../../../../config/game/spinda-wheel"
import { PkmIndex } from "../../../../../types/enum/Pokemon"
import { getPortraitSrc } from "../../../../../utils/avatar"
import { DEPTH } from "../../../game/depths"
import { selectConnectedPlayer, useAppSelector } from "../../../hooks"
import { cc } from "../../utils/jsx"
import "./spinda-wheel.css"

type Spin = {
  id: string
  rewards: string[]
  finalAngle: number
}

type Props = {
  spin: Spin | null
  onDone?: () => void
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function slicePath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, endAngle)
  const end = polarToCartesian(cx, cy, r, startAngle)
  const largeArc = endAngle - startAngle > 180 ? 1 : 0
  return [
    `M ${cx} ${cy}`,
    `L ${start.x} ${start.y}`,
    `A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`,
    "Z"
  ].join(" ")
}

export default function SpindaWheel({ spin, onDone }: Props) {
  const [rotation, setRotation] = useState(0)
  const spunForRef = useRef<string | null>(null)
  const player = useAppSelector(selectConnectedPlayer)

  const { zones, colors, pointerColor, size, durationMs } = SPINDA_WHEEL
  const totalWeight = useMemo(
    () => zones.reduce((s, z) => s + z.weight, 0),
    [zones]
  )

  const slices = useMemo(() => {
    let cursor = 0
    return zones.map((z, i) => {
      const angle = (z.weight / totalWeight) * 360
      const start = cursor
      const end = cursor + angle
      cursor = end
      const mid = start + angle / 2
      return { zone: z, start, end, mid, color: colors[i % colors.length] }
    })
  }, [zones, totalWeight, colors])

  useEffect(() => {
    if (!spin) return
    if (spunForRef.current === spin.id) return
    spunForRef.current = spin.id
    requestAnimationFrame(() => {
      setRotation((prev) => {
        const base = Math.ceil(prev / 360) * 360
        return base + spin.finalAngle
      })
    })
    setTimeout(() => onDone?.(), durationMs + 1500)
  }, [spin, onDone, durationMs, zones, player])

  const cx = 250
  const cy = 250
  const r = 244
  const iconRadius = r * 0.8

  const rewards =
    (player?.spindaWheel?.rewards as unknown as string[] | undefined) ??
    spin?.rewards ??
    []

  function getRewardIcon(zone: SpindaWheelZone, reward: string) {
    if (zone.type === "encounter") return getPortraitSrc(PkmIndex[reward])
    return `/assets/item/${reward}.png`
  }

  return (
    <div
      className="spinda-wheel-container"
      style={{
        zIndex: DEPTH.SPINDA_WHEEL,
        ["--wheel-size" as string]: `${size}px`,
        ["--spin-duration" as string]: `${durationMs}ms`,
        ["--pointer-color" as string]: pointerColor
      }}
    >
      <div className="spinda-wheel-viewport">
        <div className="spinda-wheel-pointer" aria-hidden="true" />
        <div
          className="spinda-wheel"
          style={{ transform: `rotate(${rotation}deg)` }}
          aria-label="Spinda wheel"
        >
          <svg className="spinda-wheel-svg" viewBox="0 0 500 500" role="img">
            <defs>
              <clipPath
                id="spinda-icon-circle"
                clipPathUnits="objectBoundingBox"
              >
                <circle cx="0.5" cy="0.5" r="0.5" />
              </clipPath>
            </defs>
            {slices.map((s, i) => {
              const iconPos = polarToCartesian(cx, cy, iconRadius, s.mid)
              const iconSize = 48
              const reward = rewards[i] ?? s.zone.type
              const isEncounter = s.zone.type === "encounter"
              return (
                <g key={`${s.zone.type}-${i}`}>
                  <path
                    d={slicePath(cx, cy, r, s.start, s.end)}
                    fill={s.color}
                    stroke="#5a3a1a"
                    strokeWidth="2"
                  />
                  <g transform={`rotate(${s.mid}, ${iconPos.x}, ${iconPos.y})`}>
                    <image
                      className={cc("spinda-wheel-icon", s.zone.type)}
                      href={getRewardIcon(s.zone, reward)}
                      x={iconPos.x - iconSize / 2}
                      y={iconPos.y - iconSize / 2}
                      width={iconSize}
                      height={iconSize}
                      clipPath={
                        isEncounter ? "url(#spinda-icon-circle)" : undefined
                      }
                    />
                    {isEncounter && (
                      <circle
                        cx={iconPos.x}
                        cy={iconPos.y}
                        r={iconSize / 2}
                        fill="none"
                        stroke="#000000"
                        strokeWidth="1"
                      />
                    )}
                  </g>
                </g>
              )
            })}
          </svg>
        </div>
        <div
          className="spinda-wheel-center"
          style={{
            transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
            transformOrigin: "center"
          }}
        >
          <img src="assets/ui/spinda_wheel/center.png"></img>
        </div>
      </div>
    </div>
  )
}
