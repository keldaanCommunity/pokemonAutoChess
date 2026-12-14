import type { PixelArt } from "./pixel-art-grid"

/**
 * FIRE auto-attack base: launch flare, fireball in flight, rising embers, impact blaze.
 * The palette is the one of the game's fire attacks (FIRE/melee, Blast Burn, Flame Charge, Searing Shot,
 * Wheel of Fire), so these effects match the fire melee animation that stays in the atlas.
 * Fire always burns upward: flames and embers rise whatever the direction of flight, which also keeps it
 * apart from the electric spark, whose yellow is close.
 */
const FIRE_PALETTE = {
  W: "#ffffff",
  Y: "#fff700",
  S: "#ff845a",
  R: "#d63900",
  D: "#9c0000"
}

/** Round core with flame tongues licking upward; the tongues flicker between the two frames. */
export const FIRE_BALL: PixelArt = {
  key: "auto-attack/fire/ball",
  palette: FIRE_PALETTE,
  frameDuration: 70,
  frames: [
    [
      "...R...",
      "..RSR..",
      ".RSRSR.",
      "RSYYYSR",
      "RSYYYSR",
      "RSSYSSR",
      ".RSSSR.",
      "..DDD.."
    ],
    [
      ".R...R.",
      ".RS.SR.",
      ".RSRSR.",
      "RSYYYSR",
      "RSYYYSR",
      "RSSYSSR",
      ".RSSSR.",
      "..DDD.."
    ]
  ]
}

/** Embers shed behind the ball: they rise and cool from yellow to dark red. */
export const FIRE_TRAIL: PixelArt = {
  key: "auto-attack/fire/trail",
  palette: FIRE_PALETTE,
  frameDuration: 55,
  frames: [
    ["...", "...", ".Y.", "YSY", ".S."],
    ["...", ".Y.", "SYS", ".R.", "..."],
    [".S.", "RSR", "...", "...", "..."],
    [".D.", "...", "...", "...", "..."]
  ]
}

/** A small flare where the ball leaves the caster, rising as it fades; no white, which would read as a hit. */
export const FIRE_LAUNCH: PixelArt = {
  key: "auto-attack/fire/launch",
  palette: FIRE_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "...R...",
      "..RSR..",
      "..SYS..",
      "...R...",
      "......."
    ],
    [
      "..R.R..",
      ".R.S.R.",
      "..RSR..",
      ".RSYSR.",
      "..SYS..",
      "..RSR..",
      "......."
    ],
    [
      ".R...R.",
      "...R...",
      ".R...R.",
      "...S...",
      "..R.R..",
      ".......",
      "......."
    ],
    [
      ".D...D.",
      ".......",
      "...D...",
      ".......",
      ".......",
      ".......",
      "......."
    ]
  ]
}

/** Blaze: a white-hot core flares into flames that shoot upward, then leave embers drifting up. */
export const FIRE_IMPACT: PixelArt = {
  key: "auto-attack/fire/impact",
  palette: FIRE_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....RSR.....",
      "....RSYSR....",
      "....SYWYS....",
      "....RSYSR....",
      ".....RSR.....",
      ".............",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      "......R......",
      "...R..S..R...",
      "...RS.S.SR...",
      "....SRSRS....",
      "..RSSYYYSSR..",
      "..RSYYWYYSR..",
      "..RSSYYYSSR..",
      "...RSSSSSR...",
      "....RRRRR....",
      "......D......",
      ".............",
      "............."
    ],
    [
      "...R.....R...",
      "...S..R..S...",
      "..R...S...R..",
      "......R......",
      "...R.SSS.R...",
      "....SRYRS....",
      "...RSYSYSR...",
      "....RSSSR....",
      ".....RDR.....",
      "..R.......R..",
      ".............",
      ".............",
      "............."
    ],
    [
      "..D.......D..",
      "....R...R....",
      "......D......",
      "...D.....D...",
      "....D.R.D....",
      "......D......",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      "............."
    ]
  ]
}
