import type { PixelArt } from "./pixel-art-grid"

/**
 * FIRE auto-attack base: a flame thrown at the target that sets it alight.
 * The fire colors are the ones of the game's fire attacks (FIRE/melee, Blast Burn, Flame Charge, Searing Shot,
 * Wheel of Fire); the two warm greys are the smoke it leaves, which no other type has.
 * Fire burns upward and consumes: the head is a flame whose tip always points up whatever the direction of
 * flight, its sparks rise and go out into smoke, and the impact catches fire from below in tongues of flame
 * that die down into embers and smoke, where most other types burst outward. The rising flame also keeps it
 * apart from the electric spark, whose yellow is close.
 */
const FIRE_PALETTE = {
  W: "#ffffff",
  Y: "#fff700",
  S: "#ff845a",
  R: "#d63900",
  D: "#9c0000",
  G: "#7b6b63",
  K: "#4a3c3c"
}

/** A teardrop flame, tip up; its tongues lean left, stand, lean right, then fork, so it flickers. No white. */
export const FIRE_BALL: PixelArt = {
  key: "auto-attack/fire/ball",
  palette: FIRE_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "..R....",
      "..RS...",
      ".RSR..R",
      ".RSYSRS",
      "RSYYYSR",
      "RSYYYSR",
      ".RSYSR.",
      ".DRSRD.",
      "..DDD.."
    ],
    [
      "...R...",
      "...S...",
      "..RSR..",
      ".RSYSR.",
      "RSYYYSR",
      "RSYYYSR",
      ".RSYSR.",
      ".DRSRD.",
      "..DDD.."
    ],
    [
      "....R..",
      "...SR..",
      "R..RSR.",
      "SRSYSR.",
      "RSYYYSR",
      "RSYYYSR",
      ".RSYSR.",
      ".DRSRD.",
      "..DDD.."
    ],
    [
      ".......",
      ".R...R.",
      ".RS.SR.",
      ".RSRSR.",
      "RSYSYSR",
      "RSYYYSR",
      ".RSYSR.",
      ".DRSRD.",
      "..DDD.."
    ]
  ]
}

/** Sparks shed behind the flame: each rises, cools from yellow to dark red, then goes out in a puff of smoke. */
export const FIRE_TRAIL: PixelArt = {
  key: "auto-attack/fire/trail",
  palette: FIRE_PALETTE,
  frameDuration: 45,
  frames: [
    ["...", "...", "...", ".S.", "SYS", ".R.", "...", "...", "..."],
    ["...", "...", ".S.", "RYR", ".R.", "...", "...", "...", "..."],
    ["...", "...", ".R.", "RSR", "...", "...", "...", "...", "..."],
    ["...", ".D.", "GRG", ".G.", "...", "...", "...", "...", "..."],
    [".GG", "GKG", "GG.", "...", "...", "...", "...", "...", "..."],
    ["..G", "KK.", "...", "...", "...", "...", "...", "...", "..."]
  ]
}

/**
 * Where the flame leaves the caster, a spark catches like a struck match, grows into a small flame that rises
 * off it, and leaves a wisp of smoke; no white, which would read as a hit.
 */
export const FIRE_LAUNCH: PixelArt = {
  key: "auto-attack/fire/launch",
  palette: FIRE_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      ".......",
      "...S...",
      "..SYS..",
      "...S...",
      "......."
    ],
    [
      ".......",
      "...R...",
      "..RSR..",
      "..SYS..",
      ".RSYSR.",
      "..RDR..",
      "......."
    ],
    [
      "...R...",
      "..RS...",
      "..SYR..",
      "...S...",
      "...D...",
      ".......",
      "......."
    ],
    [
      "...GG..",
      "..GKG..",
      "...G...",
      ".......",
      ".......",
      ".......",
      "......."
    ]
  ]
}

/**
 * The target catches fire: a brief white-hot flash, three tongues of uneven height leap up from below and
 * waver, then they die down into embers while smoke rises off them. Flames only ever go up.
 */
export const FIRE_IMPACT: PixelArt = {
  key: "auto-attack/fire/impact",
  palette: FIRE_PALETTE,
  frameDuration: 35,
  frames: [
    [
      ".............",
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
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....R...R...",
      "..R..SR.RS...",
      "..RS.SYRSY.R.",
      "..SYRYYSYYRS.",
      ".RSYYYWYYYSR.",
      ".RSYYYYYYYSR.",
      "..RSSSSSSSR..",
      "...DDDDDDD...",
      "............."
    ],
    [
      "......R......",
      ".....RS......",
      "..R..RSR.....",
      "..S..SYR..R..",
      ".RS.RSYSR.SR.",
      ".RSRSYYYSRSR.",
      ".RSYSYYYSYSR.",
      "RSYYYYYYYYYSR",
      ".RSYYYYYYYSR.",
      "..RSSYYYSSR..",
      "...RRSSSRR...",
      "....DDDDD....",
      "............."
    ],
    [
      ".....R.......",
      "....RS...R...",
      ".R..S....S...",
      ".S..RS..RS...",
      ".RS.RSR.RSR..",
      "..SRSYSRSYR..",
      ".RSYSYYSYSR..",
      ".RSYYYYYYSR..",
      "..RSYYYYSR...",
      "...RSSSSR....",
      "....RDRDR....",
      ".............",
      "............."
    ],
    [
      ".............",
      "...GG........",
      "..GKKG.......",
      "...GKG...GG..",
      "....G...GKG..",
      ".....R.......",
      "....RS.......",
      "....SYR..R...",
      "...RSYSR.S...",
      "...RSYYSRSR..",
      "....RSSSRR...",
      ".....DDDD....",
      "............."
    ],
    [
      "..GG.....G...",
      ".G..K...K.G..",
      "..K.G........",
      ".............",
      ".............",
      ".............",
      "......D......",
      ".............",
      "....D...R....",
      ".......D.....",
      ".............",
      ".............",
      "............."
    ]
  ]
}
