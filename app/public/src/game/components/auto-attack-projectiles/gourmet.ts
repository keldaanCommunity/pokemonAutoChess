import type { PixelArt } from "./pixel-art-grid"

/**
 * GOURMET auto-attack base: a chocolate chip cookie, aroma wisps, a puff of aroma, the cookie eaten bite by bite.
 * The salmon and red of the gourmet synergy icon are the aroma; the cookie is biscuit and caramel browns with
 * dark chips, which keep it apart from the fairy pinks, and there is no pure gold, which reads as electric.
 * Gourmet is savoured: the cookie bobs as if held out, wavy aroma lines sway as they drift (fire rises in
 * tongues of flame), and the impact is eaten from one side in big round bites, each leaving a rim notched
 * by teeth, its crumbs dropping straight down. No other type gets eaten.
 */
const GOURMET_PALETTE = {
  W: "#ffffff",
  C: "#fff4e0",
  S: "#ff8473",
  R: "#e55952",
  T: "#f0b860",
  B: "#a0582c",
  K: "#3a1e12"
}

/** The chocolate chip cookie, bobbing a pixel up and down. */
export const GOURMET_COOKIE: PixelArt = {
  key: "auto-attack/gourmet/cookie",
  palette: GOURMET_PALETTE,
  frameDuration: 90,
  frames: [
    [
      "..KKKKK..",
      ".KCTTTTK.",
      "KCTKTTBTK",
      "KTTTTTTTK",
      "KTBTTTKTK",
      "KTTTTBTTK",
      "KBTKTTTBK",
      ".KBTTTBK.",
      "..KKKKK..",
      "........."
    ],
    [
      "..KKKKK..",
      ".KCTTTTK.",
      "KCTKTTBTK",
      "KTTTTTTTK",
      "KTBTTTKTK",
      "KTTTTBTTK",
      "KBTKTTTBK",
      ".KBTTTBK.",
      "..KKKKK..",
      "........."
    ],
    [
      ".........",
      "..KKKKK..",
      ".KCTTTTK.",
      "KCTKTTBTK",
      "KTTTTTTTK",
      "KTBTTTKTK",
      "KTTTTBTTK",
      "KBTKTTTBK",
      ".KBTTTBK.",
      "..KKKKK.."
    ],
    [
      ".........",
      "..KKKKK..",
      ".KCTTTTK.",
      "KCTKTTBTK",
      "KTTTTTTTK",
      "KTBTTTKTK",
      "KTTTTBTTK",
      "KBTKTTTBK",
      ".KBTTTBK.",
      "..KKKKK.."
    ]
  ]
}

/** An aroma wisp: a wavy line that sways as it drifts up and fades. */
export const GOURMET_TRAIL: PixelArt = {
  key: "auto-attack/gourmet/trail",
  palette: GOURMET_PALETTE,
  frameDuration: 70,
  frames: [
    [
      ".......",
      ".......",
      ".......",
      "...SS..",
      "S....S.",
      ".SS...S",
      "......."
    ],
    [
      ".......",
      ".......",
      "..SR...",
      "....S..",
      "SR...RS",
      ".......",
      "......."
    ],
    [
      ".......",
      ".SR...R",
      "...S...",
      "R...RS.",
      ".......",
      ".......",
      "......."
    ],
    [
      "R.....R",
      "..R....",
      "....R..",
      ".......",
      ".......",
      ".......",
      "......."
    ]
  ]
}

/** A sparkle and three aroma wisps rising. */
export const GOURMET_LAUNCH: PixelArt = {
  key: "auto-attack/gourmet/launch",
  palette: GOURMET_PALETTE,
  frameDuration: 50,
  frames: [
    [
      "...........",
      "...........",
      "...........",
      "...........",
      ".....S.....",
      "..S...S.S..",
      "S...SC...S.",
      ".S..CWC...S",
      ".....C....."
    ],
    [
      "...........",
      "...........",
      "...........",
      "....S......",
      ".S...S....S",
      "..S...S.S..",
      "S....C...S.",
      "....CWC....",
      ".....C....."
    ],
    [
      "...........",
      "...........",
      "......R....",
      "R...R....R.",
      ".R...R....R",
      "..R.....R..",
      "...........",
      "...........",
      "..........."
    ],
    [
      "...........",
      ".....R.....",
      "..R.....R..",
      "R..........",
      "..........R",
      "...........",
      "...........",
      "...........",
      "..........."
    ]
  ]
}

/** The cookie lands, glints, and is eaten from one side in big round bites; its crumbs drop straight down. */
export const GOURMET_IMPACT: PixelArt = {
  key: "auto-attack/gourmet/impact",
  palette: GOURMET_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      "......KKKKK......",
      "....KKCCTTTKK....",
      "...KCCTTTTBTTK...",
      "...KCTKBTTTTTK...",
      "..KCTTTTTTKTTTK..",
      "..KTTTTBTTTTKBK..",
      "...KTKTTTTTTTK...",
      "...KBTTTTBTTBK...",
      "....KKBBBBBKK....",
      "......KKKKK......",
      ".................",
      "................."
    ],
    [
      ".................",
      "....C............",
      "...CWC...........",
      "....C.KKKKK......",
      "....KKCCTTTKK....",
      "...KCCTTTTBTTK...",
      "...KCTKBTTTTTK...",
      "..KCTTTTTTKTTTK..",
      "..KTTTTTTTTTBTK..",
      "..KTBKTTTBTTTTK..",
      "..KTTTTTTKTTTTK..",
      "..KTTTTBTTTTKBK..",
      "...KTKTTTTTTTK...",
      "...KBTTTTBTTBK...",
      "....KKBBBBBKK....",
      "......KKKKK......",
      "................."
    ],
    [
      ".................",
      ".................",
      ".................",
      "......KKKKK......",
      "....KKCCTTTKK....",
      "...KCCTTTTBTT....",
      "...KCTKBTTTT.....",
      "..KCTTTTTTKTB..T.",
      "..KTTTTTTTTTB....",
      "..KTBKTTTBTB....T",
      "..KTTTTTTKTTB....",
      "..KTTTTBTTTTK.T..",
      "...KTKTTTTTT.....",
      "...KBTTTTBTTBK...",
      "....KKBBBBBKK....",
      "......KKKKK......",
      "................."
    ],
    [
      ".................",
      ".................",
      ".................",
      "......KKKKK......",
      "....KKCCTTT......",
      "...KCCTTTT.......",
      "..TKCTKBT........",
      "..KCTTTT.........",
      "..KTTTTTB........",
      ".TKTBKTTB........",
      "..KTTTTT.......T.",
      "T.KTTTTBB........",
      "...KTKTTT.......T",
      "...KBTTTTBB......",
      "....KKBBBBBK..T..",
      "......KKKKK......",
      "................."
    ],
    [
      ".................",
      ".................",
      "..........T......",
      "......KK.........",
      "....KKCK.........",
      "...KCCB..........",
      "...KCB...........",
      "..KCB............",
      "..KT.............",
      "..KTB............",
      "..KTB............",
      "..KT.............",
      ".T.KTK...........",
      "...KBTB........T.",
      "T...KKB..........",
      "......KK........T",
      "................."
    ],
    [
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      "..........T......",
      ".......T.........",
      "............T....",
      ".................",
      ".................",
      ".................",
      "...T.............",
      ".................",
      ".................",
      ".T...............",
      "...............T."
    ],
    [
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      "..........B......",
      ".......B.........",
      "............B....",
      ".................",
      ".....B...........",
      "...B.....B.......",
      "................."
    ],
    [
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      "..........B......",
      ".......B.........",
      ".....B......B...."
    ]
  ]
}

/** Melee hit: the cookie eaten in two quick bites, then its crumbs. */
export const GOURMET_HIT_BITES: PixelArt = {
  key: "auto-attack/gourmet/hit",
  palette: GOURMET_PALETTE,
  frameDuration: 45,
  frames: [
    [
      ".............",
      ".............",
      "....KKKKK....",
      "...KCTTTTK...",
      "..KCTKTTBTK..",
      "..KTTTTTTTK..",
      "..KTBTTTKTK..",
      "..KTTTTBTTK..",
      "..KBTKTTTBK..",
      "...KBTTTBK...",
      "....KKKKK....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "....KKKKK....",
      "...KCTTTTK...",
      "..KCTKTTBB...",
      "..KTTTTTB...T",
      "..KTBTTTK....",
      "..KTTTTB...T.",
      "..KBTKTTTB...",
      "...KBTTTBK...",
      "....KKKKK....",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      "....KKK......",
      "...KCT.......",
      "..KCTKB......",
      "..KTTB.......",
      "..KTBB.......",
      ".TKTT........",
      "..KBTKB.....T",
      "T..KBT.......",
      "....KKK....T.",
      ".............",
      "............."
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".....T.......",
      ".......T.....",
      ".............",
      ".............",
      ".............",
      ".............",
      ".T...........",
      "............T",
      "T............"
    ],
    [
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".............",
      ".....B.......",
      ".......B.....",
      ".............",
      "....B....B...",
      ".B..........."
    ]
  ]
}
