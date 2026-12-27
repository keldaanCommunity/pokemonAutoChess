import type { PixelArt } from "./pixel-art-grid"

/**
 * WILD hit: no ranged attack uses wild, only this impact (the WILD/hit atlas sprite stays for Food Fight).
 * Crimson and wine of the wild synergy icon (types/WILD.svg) with a pink highlight, where fighting is an
 * orange-leaning red with a peach core. Wild claws: three parallel scratches, where fighting bursts in stars
 * and steel cross-slashes in white and grey.
 */
const WILD_PALETTE = {
  W: "#ffffff",
  P: "#ff9aa8",
  K: "#e0304a",
  R: "#b22334",
  D: "#4e0000"
}

/** Three claw marks slash the target one after another (white core first), then darken and drip. */
export const WILD_IMPACT: PixelArt = {
  key: "auto-attack/wild/impact",
  palette: WILD_PALETTE,
  frameDuration: 55,
  frames: [
    [
      "...............",
      ".......R.......",
      "......R........",
      ".....WP....R...",
      "....WP....R....",
      "...WP....WP....",
      "..RR....WP.....",
      ".R.....WP......",
      ".......R.......",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "..............."
    ],
    [
      "...............",
      ".......D.......",
      "......D........",
      ".....PK....R...",
      "....PK....R....",
      "...PK....WP....",
      "..DD....WP.....",
      ".D.....WP....R.",
      "......WP....R..",
      ".....WP....WP..",
      "....RR....WP...",
      "...R......R....",
      "...............",
      "...............",
      "..............."
    ],
    [
      "...............",
      ".......D.......",
      "......D........",
      ".....KR....D...",
      "....KR....D....",
      "...KR....KR....",
      "..DD....KR.....",
      ".D.....KR....D.",
      "......KR....D..",
      ".....KR....KR..",
      "....DD....KR...",
      "...D.....KR....",
      "........DD.....",
      ".......D.......",
      "..............."
    ],
    [
      "...............",
      "...............",
      "......D........",
      ".....D.........",
      "....RD....D....",
      "...DD....D.....",
      "..D.....RD.....",
      ".......RD......",
      ".R....RD....D..",
      ".....DD....D...",
      "....D.....RD...",
      "....R....DD....",
      "........D......",
      "...............",
      ".......R......."
    ],
    [
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      ".D.............",
      "...............",
      "...............",
      "....D..........",
      "...............",
      "..............."
    ]
  ]
}
