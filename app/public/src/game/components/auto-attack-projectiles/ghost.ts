import type { PixelArt } from "./pixel-art-grid"

/**
 * GHOST auto-attack base: a floating ghost, dissolving afterimages, shadow puff launch, shadow cloud impact.
 * The pale blue and lavenders are the will-o'-wisps of the former GHOST/range (also Poltergeist), the dark
 * violets the outline of Hex and Shadow Ball: bluer and darker than the psychic pinks.
 * Ghost phases: the head and every effect fade in and out through a checker dither, where electric jitters,
 * water falls, fire rises, grass spins a leaf, psychic pulses, flying swirls and bug buzzes.
 */
const GHOST_PALETTE = {
  W: "#ffffff",
  P: "#bdcef7",
  L: "#b594de",
  M: "#8c63bd",
  D: "#42217b",
  K: "#210829"
}

/** A little ghost floating to its target: its hem waves, and one frame out of four it phases out (fill dithered away). */
export const GHOST_SPIRIT: PixelArt = {
  key: "auto-attack/ghost/spirit",
  palette: GHOST_PALETTE,
  frameDuration: 70,
  frames: [
    [
      "...DDD...",
      "..DPPPD..",
      ".DPPPPPD.",
      "DPPPPPPLD",
      "DPKPPKPLD",
      "DPKPPKPLD",
      "DPPPPPPLD",
      "DPPPPPLLD",
      "DLLLLLLMD",
      "DMD.DMD.D"
    ],
    [
      "...DDD...",
      "..DPPPD..",
      ".DPPPPPD.",
      "DPPPPPPLD",
      "DPKPPKPLD",
      "DPKPPKPLD",
      "DPPPPPPLD",
      "DPPPPPLLD",
      "DLLLLLLMD",
      "D.DMD.DMD"
    ],
    [
      "...DDD...",
      "..DP.PD..",
      ".DP.P.PD.",
      "DP.P.P.LD",
      "D.K.PKP.D",
      "DPKP.K.LD",
      "D.P.P.P.D",
      "DP.P.P.LD",
      "D.L.L.L.D",
      "DMD.DMD.D"
    ],
    [
      "...DDD...",
      "..DPPPD..",
      ".DPPPPPD.",
      "DPPPPPPLD",
      "DPKPPKPLD",
      "DPKPPKPLD",
      "DPPPPPPLD",
      "DPPPPPLLD",
      "DLLLLLLMD",
      "D.DMD.DMD"
    ]
  ]
}

/** Afterimage puffs that dissolve through a checker dither. */
export const GHOST_TRAIL: PixelArt = {
  key: "auto-attack/ghost/trail",
  palette: GHOST_PALETTE,
  frameDuration: 60,
  frames: [
    [".L.", "LML", ".L."],
    ["L.L", ".M.", "L.L"],
    [".M.", "...", ".M."]
  ]
}

/** A shadow puff opening into a bumpy ring that dissolves. */
export const GHOST_LAUNCH: PixelArt = {
  key: "auto-attack/ghost/launch",
  palette: GHOST_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".........",
      ".........",
      "....M....",
      "...MPM...",
      "..MPPPM..",
      "...MPM...",
      "....M....",
      ".........",
      "........."
    ],
    [
      ".........",
      "..DDDD...",
      "..LLLLD..",
      "..D...LD.",
      ".DL...LD.",
      ".DL...D..",
      "..DLLLL..",
      "...DDDD..",
      "........."
    ],
    [
      "..M...M..",
      "...M.M...",
      "..M...M..",
      ".M.....M.",
      "M.......M",
      ".M.....M.",
      "..M...M..",
      "...M.M...",
      "..M...M.."
    ]
  ]
}

/** A pale flash swallowed by a bumpy shadow cloud (the shape of the former GHOST/hit), then dissolving through a checker dither. */
export const GHOST_IMPACT: PixelArt = {
  key: "auto-attack/ghost/impact",
  palette: GHOST_PALETTE,
  frameDuration: 50,
  frames: [
    [
      ".............",
      ".............",
      "....DD.DD....",
      "....LLDLL....",
      "...DLPPPLD...",
      "..DLLWWWLLD..",
      "..DPPWWWPPD..",
      "..DLLWWWLLD..",
      "...DLPPPLD...",
      "....LLDLL....",
      "....DD.DD....",
      ".............",
      "............."
    ],
    [
      ".............",
      "...DDD.DDD...",
      "...MMMMMMM...",
      "..DMLLLLLMD..",
      "..DMLPLPLMD..",
      ".DMLLPWPLLMD.",
      "DMLPPWWWPPLMD",
      ".DMLLPWPLLMD.",
      "..DMLPLPLMD..",
      "..DMLLLLLMD..",
      "...MMMMMMM...",
      "...DDD.DDD...",
      "............."
    ],
    [
      "...DD...DD...",
      "..DLLLDLLLD..",
      "..DLMMLMMLD..",
      "..DMKKMKKMD..",
      ".DLMK.K.KMLD.",
      "DLMMK...KMMLD",
      "LMMK.....KMML",
      "DLMMK...KMMLD",
      ".DLMK.K.KMLD.",
      "..DMKKMKKMD..",
      "..DLMMLMMLD..",
      "..DLLLDLLLD..",
      "...DD...DD..."
    ],
    [
      "....L...L....",
      "...L.L.L.L...",
      "..L.M.M.M.L..",
      "...M.....M...",
      "..L.......L..",
      ".L.M.....M.L.",
      "L.M.......M.L",
      ".L.M.....M.L.",
      "..L.......L..",
      "...M.....M...",
      "..L.M.M.M.L..",
      "...L.L.L.L...",
      "....L...L...."
    ],
    [
      "...M.....M...",
      "..M.M.M.M.M..",
      "...M.....M...",
      "..M.......M..",
      ".M.M.....M.M.",
      "M...........M",
      ".M.........M.",
      "M...........M",
      ".M.M.....M.M.",
      "..M.......M..",
      "...M.....M...",
      "..M.M.M.M.M..",
      "...M.....M..."
    ]
  ]
}
