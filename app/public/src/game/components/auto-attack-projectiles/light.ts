import type { PixelArt } from "./pixel-art-grid"

/**
 * LIGHT auto-attack base: launch flash, glowing orb in flight, impact burst.
 * One palette for the three beats so cause and effect read as the same energy.
 * Formerly the ELECTRIC auto attack: players read the glowing orb as light, so ELECTRIC got a lightning bolt.
 */
const LIGHT_PALETTE = {
  W: "#ffffff",
  Y: "#fff04a",
  G: "#ffbf1f",
  O: "#c2620a"
}

/** Symmetric glow, never rotated: rotating pixel art breaks its grid. Direction comes from the trail. */
export const LIGHT_ORB: PixelArt = {
  key: "auto-attack/light/orb",
  palette: LIGHT_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "..OGO..",
      ".OGYGO.",
      "OGYWYGO",
      "GYWWWYG",
      "OGYWYGO",
      ".OGYGO.",
      "..OGO.."
    ],
    [
      "..OGO..",
      ".OYWYO.",
      "OYWWWYO",
      "GWWWWWG",
      "OYWWWYO",
      ".OYWYO.",
      "..OGO.."
    ]
  ]
}

/** Glints left behind the orb; dropped with a sideways jitter so the trail shimmers. */
export const LIGHT_TRAIL: PixelArt = {
  key: "auto-attack/light/trail",
  palette: LIGHT_PALETTE,
  frameDuration: 45,
  frames: [
    [".Y.", "YWY", ".Y."],
    [".G.", "GYG", ".G."],
    ["...", ".O.", "..."]
  ]
}

export const LIGHT_LAUNCH: PixelArt = {
  key: "auto-attack/light/launch",
  palette: LIGHT_PALETTE,
  // No white: white is the hit flash, a white burst on the caster reads as the caster being hit.
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "...G...",
      "..GYG..",
      "...G...",
      ".......",
      "......."
    ],
    [
      "O..G..O",
      ".G.Y.G.",
      "..GYG..",
      "GYYYYYG",
      "..GYG..",
      ".G.Y.G.",
      "O..G..O"
    ],
    [
      "O.....O",
      "...O...",
      ".......",
      ".O.G.O.",
      ".......",
      "...O...",
      "O.....O"
    ]
  ]
}

export const LIGHT_IMPACT: PixelArt = {
  key: "auto-attack/light/impact",
  palette: LIGHT_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".....OGO.....",
      "....OYYYO....",
      "...OYWWWYO...",
      "...GYWWWYG...",
      "...OYWWWYO...",
      "....OYYYO....",
      ".....OGO.....",
      ".............",
      ".............",
      "............."
    ],
    [
      "......Y......",
      "...Y..Y..Y...",
      "....Y.W.Y....",
      ".....YWY.....",
      "..G.YWWWY.G..",
      "...YWWWWWY...",
      "YYWWWWWWWWWYY",
      "...YWWWWWY...",
      "..G.YWWWY.G..",
      ".....YWY.....",
      "....Y.W.Y....",
      "...Y..Y..Y...",
      "......Y......"
    ],
    [
      "G.....G.....G",
      ".Y....Y....Y.",
      "..Y..Y.Y..Y..",
      ".....G.G.....",
      "..Y.......Y..",
      ".Y.G.....G.Y.",
      "GY....W....YG",
      ".Y.G.....G.Y.",
      "..Y.......Y..",
      ".....G.G.....",
      "..Y..Y.Y..Y..",
      ".Y....Y....Y.",
      "G.....G.....G"
    ],
    [
      ".............",
      "G...........G",
      ".............",
      "......O......",
      ".............",
      "...O.....O...",
      ".O.........O.",
      "...O.....O...",
      ".............",
      "......O......",
      ".............",
      "G...........G",
      "............."
    ]
  ]
}

/**
 * XERNEAS_RAINBOW: Xerneas's variant of the LIGHT base, in the colors of its antlers ("when the horns on its
 * head shine in seven colors"). Red, orange, violet and cyan are the antler segments of its sprites; the
 * blue is those of its shiny sprite, brighter than the normal one's dull #2b4780; the gold is its antlers,
 * more saturated than the sprites' pale gold, which merged with the cream core. In rainbow order, outlined
 * in the navy of its shiny sprite's body for light maps. The only multicolored auto attack: its colors
 * twinkle on its antlers, run around the orb, are dropped one after another along the path and split apart
 * on impact.
 */
const XERNEAS_RAINBOW_PALETTE = {
  W: "#ffffff",
  L: "#fff6cc",
  R: "#f65952",
  O: "#ffae00",
  A: "#ffd23a",
  C: "#2cafdc",
  B: "#0f63ad",
  V: "#7b69b4",
  N: "#001e71"
}

/**
 * A jewel whose ring of antler colors runs clockwise a pixel per frame around a cream glint: about one turn
 * per flight.
 */
export const XERNEAS_RAINBOW_ORB: PixelArt = {
  key: "auto-attack/xerneas-rainbow/orb",
  palette: XERNEAS_RAINBOW_PALETTE,
  frameDuration: 30,
  frames: [
    [
      "..NNN..",
      ".NRRON.",
      "NVVLOON",
      "NVLLLAN",
      "NBBLAAN",
      ".NBCCN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NVRRN.",
      "NVVLRON",
      "NBLLLON",
      "NBCLAAN",
      ".NCCAN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NVVRN.",
      "NBBLRRN",
      "NBLLLON",
      "NCCLOON",
      ".NCAAN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NBVVN.",
      "NBBLVRN",
      "NCLLLRN",
      "NCALOON",
      ".NAAON.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NBBVN.",
      "NCCLVVN",
      "NCLLLRN",
      "NAALRRN",
      ".NAOON.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NCBBN.",
      "NCCLBVN",
      "NALLLVN",
      "NAOLRRN",
      ".NOORN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NCCBN.",
      "NAALBBN",
      "NALLLVN",
      "NOOLVVN",
      ".NORRN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NACCN.",
      "NAALCBN",
      "NOLLLBN",
      "NORLVVN",
      ".NRRVN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NAACN.",
      "NOOLCCN",
      "NOLLLBN",
      "NRRLBBN",
      ".NRVVN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NOAAN.",
      "NOOLACN",
      "NRLLLCN",
      "NRVLBBN",
      ".NVVBN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NOOAN.",
      "NRRLAAN",
      "NRLLLCN",
      "NVVLCCN",
      ".NVBBN.",
      "..NNN.."
    ],
    [
      "..NNN..",
      ".NROON.",
      "NRRLOAN",
      "NVLLLAN",
      "NVBLCCN",
      ".NBBCN.",
      "..NNN.."
    ]
  ]
}

type RainbowColor = "R" | "O" | "A" | "C" | "B" | "V"

/**
 * A glint in one antler color, the same shape as the LIGHT glints. It lasts a little longer than one turn
 * of the six colors, so the whole rainbow trails the orb.
 */
const rainbowGlint = (color: RainbowColor, name: string): PixelArt => ({
  key: `auto-attack/xerneas-rainbow/trail-${name}`,
  palette: XERNEAS_RAINBOW_PALETTE,
  frameDuration: 45,
  frames: [
    [`.${color}.`, `${color}L${color}`, `.${color}.`],
    [`.${color}.`, `${color}L${color}`, `.${color}.`],
    [`.${color}.`, `${color}${color}${color}`, `.${color}.`],
    ["...", `.${color}.`, "..."]
  ]
})

export const XERNEAS_RAINBOW_TRAIL_RED = rainbowGlint("R", "red")
export const XERNEAS_RAINBOW_TRAIL_ORANGE = rainbowGlint("O", "orange")
export const XERNEAS_RAINBOW_TRAIL_GOLD = rainbowGlint("A", "gold")
export const XERNEAS_RAINBOW_TRAIL_CYAN = rainbowGlint("C", "cyan")
export const XERNEAS_RAINBOW_TRAIL_BLUE = rainbowGlint("B", "blue")
export const XERNEAS_RAINBOW_TRAIL_VIOLET = rainbowGlint("V", "violet")

/** Dropped in turn, in rainbow order, so the path is painted in the antler colors. */
export const XERNEAS_RAINBOW_TRAILS = [
  XERNEAS_RAINBOW_TRAIL_RED,
  XERNEAS_RAINBOW_TRAIL_ORANGE,
  XERNEAS_RAINBOW_TRAIL_GOLD,
  XERNEAS_RAINBOW_TRAIL_CYAN,
  XERNEAS_RAINBOW_TRAIL_BLUE,
  XERNEAS_RAINBOW_TRAIL_VIOLET
]

/**
 * The antlers shine through the wind-up: one glint per antler color, in rainbow order, flaring here and
 * there around their middle while the previous one fades. The orb is born in that middle at the shot.
 * Bigger than the trail glints: smaller ones got lost in the antlers' own colors.
 */
export const XERNEAS_RAINBOW_CHARGE: PixelArt = {
  key: "auto-attack/xerneas-rainbow/charge",
  palette: XERNEAS_RAINBOW_PALETTE,
  frameDuration: 50,
  frames: [
    [
      "...............",
      "...R...........",
      "...R...........",
      ".RRLRR.........",
      "...R...........",
      "...R...........",
      "...............",
      ".......V.......",
      "......VVV......",
      ".......V.......",
      "..............."
    ],
    [
      "...............",
      "...............",
      "...R...........",
      "..RRR..........",
      "...R.......O...",
      "...........O...",
      ".........OOLOO.",
      "...........O...",
      "...........O...",
      "...............",
      "..............."
    ],
    [
      ".......A.......",
      ".......A.......",
      ".....AALAA.....",
      ".......A.......",
      ".......A.......",
      "...........O...",
      "..........OOO..",
      "...........O...",
      "...............",
      "...............",
      "..............."
    ],
    [
      "...............",
      ".......A.......",
      "......AAA......",
      ".......A.......",
      "...............",
      "...C...........",
      "...C...........",
      ".CCLCC.........",
      "...C...........",
      "...C...........",
      "..............."
    ],
    [
      "...........B...",
      "...........B...",
      ".........BBLBB.",
      "...........B...",
      "...........B...",
      "...............",
      "...C...........",
      "..CCC..........",
      "...C...........",
      "...............",
      "..............."
    ],
    [
      "...............",
      "...........B...",
      "..........BBB..",
      "...........B...",
      "...............",
      "...............",
      ".......V.......",
      ".......V.......",
      ".....VVLVV.....",
      ".......V.......",
      ".......V......."
    ]
  ]
}

/** A gold glint opening into the six antler colors. No white: it would read as the caster being hit. */
export const XERNEAS_RAINBOW_LAUNCH: PixelArt = {
  key: "auto-attack/xerneas-rainbow/launch",
  palette: XERNEAS_RAINBOW_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "...O...",
      "..OAO..",
      "...O...",
      ".......",
      "......."
    ],
    [
      ".......",
      "...R...",
      ".V...O.",
      "...A...",
      ".B...A.",
      "...C...",
      "......."
    ],
    [
      "...R...",
      "V.....O",
      ".......",
      ".......",
      ".......",
      "B.....A",
      "...C..."
    ]
  ]
}

/**
 * The orb lights up white inside its outline (which keeps it apart from the target's white hit flash), then
 * splits like light through a prism into six glints, one per color.
 */
export const XERNEAS_RAINBOW_IMPACT: PixelArt = {
  key: "auto-attack/xerneas-rainbow/impact",
  palette: XERNEAS_RAINBOW_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      ".............",
      ".....NNN.....",
      "....NRRON....",
      "...NVVWOON...",
      "...NVWWWAN...",
      "...NBBWAAN...",
      "....NBCCN....",
      ".....NNN.....",
      ".............",
      ".............",
      "............."
    ],
    [
      ".............",
      "......R......",
      ".....RLR.....",
      "..V...R...O..",
      ".VLV..L..OLO.",
      "..V..LWL..O..",
      "....LWWWL....",
      "..B..LWL..A..",
      ".BLB..L..ALA.",
      "..B...C...A..",
      ".....CLC.....",
      "......C......",
      "............."
    ],
    [
      "......R......",
      ".....RLR.....",
      "..V...R...O..",
      ".VLV.....OLO.",
      "..V.......O..",
      "......L......",
      ".....LWL.....",
      "......L......",
      "..B.......A..",
      ".BLB.....ALA.",
      "..B...C...A..",
      ".....CLC.....",
      "......C......"
    ],
    [
      "......R......",
      ".............",
      ".............",
      ".V.........O.",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".B.........A.",
      ".............",
      ".............",
      "......C......"
    ]
  ]
}
