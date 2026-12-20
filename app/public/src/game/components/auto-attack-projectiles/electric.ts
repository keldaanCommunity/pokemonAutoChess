import type { PixelArt } from "./pixel-art-grid"
import type { BoltTrailArt } from "./pixel-projectile"

/**
 * ELECTRIC auto-attack base: a crackling ball of electricity with a short lightning bolt crackling
 * behind it, then three bolts strike the target. The yellows are the ELECTRIC synergy icon's; the dark
 * gold shadow keeps the bolt readable on light maps. Electric zaps: the bolt is short, irregular
 * pieces (random variant, random flicker phase, a gap now and then) with forks branching off.
 */
const ELECTRIC_PALETTE = {
  W: "#ffffff",
  Y: "#fdff4a",
  D: "#b79a00"
}

/** A ball of electricity; its two crackling arcs turn a quarter per frame, the one rotation exact on the grid. */
export const ELECTRIC_SPARK: PixelArt = {
  key: "auto-attack/electric/spark",
  palette: ELECTRIC_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".......D.",
      "......Y.D",
      "..DYYYDY.",
      "..YWWWY..",
      "..YWWWY..",
      "..YWWWY..",
      "..DYYYDY.",
      "......Y.D",
      ".......D."
    ],
    [
      ".........",
      ".........",
      "..DYYYD..",
      "..YWWWY..",
      "..YWYWY..",
      "..YWWWY..",
      ".YDYYYDY.",
      "D.Y...Y.D",
      ".D.....D."
    ],
    [
      ".D.......",
      "D.Y......",
      ".YDYYYD..",
      "..YWWWY..",
      "..YWWWY..",
      "..YWWWY..",
      ".YDYYYD..",
      "D.Y......",
      ".D......."
    ],
    [
      ".D.....D.",
      "D.Y...Y.D",
      ".YDYYYDY.",
      "..YWWWY..",
      "..YWYWY..",
      "..YWWWY..",
      "..DYYYD..",
      ".........",
      "........."
    ]
  ]
}

export const ELECTRIC_LAUNCH: PixelArt = {
  key: "auto-attack/electric/launch",
  palette: ELECTRIC_PALETTE,
  // No white: white is the hit flash, a white burst on the caster reads as the caster being hit.
  frameDuration: 40,
  frames: [
    [
      ".......",
      ".......",
      "...D...",
      "..DYD..",
      "...D...",
      ".......",
      "......."
    ],
    [
      "...D...",
      "D..Y..D",
      ".Y.Y.Y.",
      "..YYY..",
      ".Y.Y.Y.",
      "D..Y..D",
      "...D..."
    ],
    [
      ".......",
      "...D...",
      ".D...D.",
      ".......",
      ".D...D.",
      "...D...",
      "......."
    ]
  ]
}

/**
 * Bolt pieces, four variants per exact grid axis (horizontal, vertical and both diagonals: no rotation).
 * Each piece's ends sit on its box's axis, so pieces laid end to end chain into one bolt, and every
 * variant crosses the box's center, where a fork may branch off. A piece lives 75 ms.
 */
export const ELECTRIC_BOLT_HORIZONTAL_1: PixelArt = {
  key: "auto-attack/electric/bolt-horizontal-1",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      "...W.....",
      "..WDW....",
      ".WD.W..W.",
      ".D..DWWD.",
      ".....WD..",
      ".....D..."
    ],
    [
      ".........",
      "...Y.....",
      "..YDY....",
      ".YD.Y..Y.",
      ".D..DYYD.",
      ".....YD..",
      ".....D..."
    ],
    [
      ".........",
      "...D.....",
      ".........",
      ".D..D..D.",
      ".........",
      ".....D...",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_HORIZONTAL_2: PixelArt = {
  key: "auto-attack/electric/bolt-horizontal-2",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".....W...",
      ".....WW..",
      ".W..WDDW.",
      ".DW.W..D.",
      "..DWD....",
      "...D....."
    ],
    [
      ".........",
      ".....Y...",
      ".....YY..",
      ".Y..YDDY.",
      ".DY.Y..D.",
      "..DYD....",
      "...D....."
    ],
    [
      ".........",
      ".....D...",
      ".........",
      ".D..D..D.",
      ".........",
      "...D.....",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_HORIZONTAL_3: PixelArt = {
  key: "auto-attack/electric/bolt-horizontal-3",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".........",
      "..WW.....",
      ".WDDW.WW.",
      ".D..DWDD.",
      ".....D...",
      "........."
    ],
    [
      ".........",
      ".........",
      "..YY.....",
      ".YDDY.YY.",
      ".D..DYDD.",
      ".....D...",
      "........."
    ],
    [
      ".........",
      ".........",
      "...D.....",
      ".D.....D.",
      ".....D...",
      ".........",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_HORIZONTAL_4: PixelArt = {
  key: "auto-attack/electric/bolt-horizontal-4",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".........",
      ".....W...",
      ".W..WDWW.",
      ".DWWD.DD.",
      "..DD.....",
      "........."
    ],
    [
      ".........",
      ".........",
      ".....Y...",
      ".Y..YDYY.",
      ".DYYD.DD.",
      "..DD.....",
      "........."
    ],
    [
      ".........",
      ".........",
      ".....D...",
      ".D.....D.",
      "...D.....",
      ".........",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_VERTICAL_1: PixelArt = {
  key: "auto-attack/electric/bolt-vertical-1",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".......",
      "...W...",
      "..WD...",
      ".WD....",
      ".DWW...",
      "..DDWW.",
      "....WD.",
      "...WD..",
      "...D..."
    ],
    [
      ".......",
      "...Y...",
      "..YD...",
      ".YD....",
      ".DYY...",
      "..DDYY.",
      "....YD.",
      "...YD..",
      "...D..."
    ],
    [
      ".......",
      "...D...",
      ".......",
      ".D.....",
      "...D...",
      ".....D.",
      ".......",
      "...D...",
      "......."
    ]
  ]
}

export const ELECTRIC_BOLT_VERTICAL_2: PixelArt = {
  key: "auto-attack/electric/bolt-vertical-2",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".......",
      "...W...",
      "...DW..",
      "....DW.",
      "...WWD.",
      ".WWDD..",
      ".DW....",
      "..DW...",
      "...D..."
    ],
    [
      ".......",
      "...Y...",
      "...DY..",
      "....DY.",
      "...YYD.",
      ".YYDD..",
      ".DY....",
      "..DY...",
      "...D..."
    ],
    [
      ".......",
      "...D...",
      ".......",
      ".....D.",
      "...D...",
      ".D.....",
      ".......",
      "...D...",
      "......."
    ]
  ]
}

export const ELECTRIC_BOLT_VERTICAL_3: PixelArt = {
  key: "auto-attack/electric/bolt-vertical-3",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".......",
      "...W...",
      "..WD...",
      "..W....",
      "..DW...",
      "...DW..",
      "...WD..",
      "...W...",
      "...D..."
    ],
    [
      ".......",
      "...Y...",
      "..YD...",
      "..Y....",
      "..DY...",
      "...DY..",
      "...YD..",
      "...Y...",
      "...D..."
    ],
    [
      ".......",
      "...D...",
      ".......",
      "..D....",
      ".......",
      "....D..",
      ".......",
      "...D...",
      "......."
    ]
  ]
}

export const ELECTRIC_BOLT_VERTICAL_4: PixelArt = {
  key: "auto-attack/electric/bolt-vertical-4",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".......",
      "...W...",
      "...DW..",
      "....W..",
      "...WD..",
      "..WD...",
      "..DW...",
      "...W...",
      "...D..."
    ],
    [
      ".......",
      "...Y...",
      "...DY..",
      "....Y..",
      "...YD..",
      "..YD...",
      "..DY...",
      "...Y...",
      "...D..."
    ],
    [
      ".......",
      "...D...",
      ".......",
      "....D..",
      ".......",
      "..D....",
      ".......",
      "...D...",
      "......."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_DOWN_1: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-down-1",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".WWWWW...",
      ".DDDDW...",
      "....WD...",
      "....W....",
      "....W....",
      "...WD....",
      "...WWWWW.",
      "...DDDDD."
    ],
    [
      ".........",
      ".YYYYY...",
      ".DDDDY...",
      "....YD...",
      "....Y....",
      "....Y....",
      "...YD....",
      "...YYYYY.",
      "...DDDDD."
    ],
    [
      ".........",
      ".D.D.D...",
      ".........",
      "....D....",
      ".........",
      "....D....",
      ".........",
      "...D.D.D.",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_DOWN_2: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-down-2",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".W.......",
      ".W.......",
      ".W....WW.",
      ".W.WWWDW.",
      ".WWDDD.W.",
      ".DD....W.",
      ".......W.",
      ".......D."
    ],
    [
      ".........",
      ".Y.......",
      ".Y.......",
      ".Y....YY.",
      ".Y.YYYDY.",
      ".YYDDD.Y.",
      ".DD....Y.",
      ".......Y.",
      ".......D."
    ],
    [
      ".........",
      ".D.......",
      ".........",
      ".D.....D.",
      "...D.D...",
      ".D.....D.",
      ".........",
      ".......D.",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_DOWN_3: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-down-3",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".WW......",
      ".DDWW....",
      "...DW....",
      "....W....",
      "....W....",
      "....WW...",
      "....DDWW.",
      "......DD."
    ],
    [
      ".........",
      ".YY......",
      ".DDYY....",
      "...DY....",
      "....Y....",
      "....Y....",
      "....YY...",
      "....DDYY.",
      "......DD."
    ],
    [
      ".........",
      ".D.......",
      "...D.....",
      "....D....",
      ".........",
      "....D....",
      ".....D...",
      ".......D.",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_DOWN_4: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-down-4",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".W.......",
      ".W.......",
      ".DW......",
      "..WWWWW..",
      "..DDDDW..",
      "......DW.",
      ".......W.",
      ".......D."
    ],
    [
      ".........",
      ".Y.......",
      ".Y.......",
      ".DY......",
      "..YYYYY..",
      "..DDDDY..",
      "......DY.",
      ".......Y.",
      ".......D."
    ],
    [
      ".........",
      ".D.......",
      ".........",
      "..D......",
      "...D.D...",
      "......D..",
      ".........",
      ".......D.",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_UP_1: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-up-1",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      "...WWWWW.",
      "...WDDDD.",
      "...DW....",
      "....W....",
      "....W....",
      "....DW...",
      ".WWWWW...",
      ".DDDDD..."
    ],
    [
      ".........",
      "...YYYYY.",
      "...YDDDD.",
      "...DY....",
      "....Y....",
      "....Y....",
      "....DY...",
      ".YYYYY...",
      ".DDDDD..."
    ],
    [
      ".........",
      "...D.D.D.",
      ".........",
      "....D....",
      ".........",
      "....D....",
      ".........",
      ".D.D.D...",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_UP_2: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-up-2",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".......W.",
      ".......W.",
      ".WW....W.",
      ".WDWWW.W.",
      ".W.DDDWW.",
      ".W....DD.",
      ".W.......",
      ".D......."
    ],
    [
      ".........",
      ".......Y.",
      ".......Y.",
      ".YY....Y.",
      ".YDYYY.Y.",
      ".Y.DDDYY.",
      ".Y....DD.",
      ".Y.......",
      ".D......."
    ],
    [
      ".........",
      ".......D.",
      ".........",
      ".D.....D.",
      "...D.D...",
      ".D.....D.",
      ".........",
      ".D.......",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_UP_3: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-up-3",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      "......WW.",
      "....WWDD.",
      "....WD...",
      "....W....",
      "....W....",
      "...WW....",
      ".WWDD....",
      ".DD......"
    ],
    [
      ".........",
      "......YY.",
      "....YYDD.",
      "....YD...",
      "....Y....",
      "....Y....",
      "...YY....",
      ".YYDD....",
      ".DD......"
    ],
    [
      ".........",
      ".......D.",
      ".....D...",
      "....D....",
      ".........",
      "....D....",
      "...D.....",
      ".D.......",
      "........."
    ]
  ]
}

export const ELECTRIC_BOLT_DIAGONAL_UP_4: PixelArt = {
  key: "auto-attack/electric/bolt-diagonal-up-4",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    [
      ".........",
      ".......W.",
      ".......W.",
      "......WD.",
      "..WWWWW..",
      "..WDDDD..",
      ".WD......",
      ".W.......",
      ".D......."
    ],
    [
      ".........",
      ".......Y.",
      ".......Y.",
      "......YD.",
      "..YYYYY..",
      "..YDDDD..",
      ".YD......",
      ".Y.......",
      ".D......."
    ],
    [
      ".........",
      ".......D.",
      ".........",
      "......D..",
      "...D.D...",
      "..D......",
      ".........",
      ".D.......",
      "........."
    ]
  ]
}

/** Forks: a branch drawn from its box's first pixel along the axis. */
export const ELECTRIC_FORK_HORIZONTAL: PixelArt = {
  key: "auto-attack/electric/fork-horizontal",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [["WWWW"], ["YYYY"], ["D.D."]]
}

export const ELECTRIC_FORK_VERTICAL: PixelArt = {
  key: "auto-attack/electric/fork-vertical",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    ["W", "W", "W", "W"],
    ["Y", "Y", "Y", "Y"],
    ["D", ".", "D", "."]
  ]
}

export const ELECTRIC_FORK_DIAGONAL_DOWN: PixelArt = {
  key: "auto-attack/electric/fork-diagonal-down",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    ["W...", ".W..", "..W.", "...W"],
    ["Y...", ".Y..", "..Y.", "...Y"],
    ["D...", "....", "..D.", "...."]
  ]
}

export const ELECTRIC_FORK_DIAGONAL_UP: PixelArt = {
  key: "auto-attack/electric/fork-diagonal-up",
  palette: ELECTRIC_PALETTE,
  frameDuration: 25,
  frames: [
    ["...W", "..W.", ".W..", "W..."],
    ["...Y", "..Y.", ".Y..", "Y..."],
    ["....", "..D.", "....", "D..."]
  ]
}

export const ELECTRIC_BOLT: BoltTrailArt = {
  pieces: {
    horizontal: [
      ELECTRIC_BOLT_HORIZONTAL_1,
      ELECTRIC_BOLT_HORIZONTAL_2,
      ELECTRIC_BOLT_HORIZONTAL_3,
      ELECTRIC_BOLT_HORIZONTAL_4
    ],
    vertical: [
      ELECTRIC_BOLT_VERTICAL_1,
      ELECTRIC_BOLT_VERTICAL_2,
      ELECTRIC_BOLT_VERTICAL_3,
      ELECTRIC_BOLT_VERTICAL_4
    ],
    diagonalDown: [
      ELECTRIC_BOLT_DIAGONAL_DOWN_1,
      ELECTRIC_BOLT_DIAGONAL_DOWN_2,
      ELECTRIC_BOLT_DIAGONAL_DOWN_3,
      ELECTRIC_BOLT_DIAGONAL_DOWN_4
    ],
    diagonalUp: [
      ELECTRIC_BOLT_DIAGONAL_UP_1,
      ELECTRIC_BOLT_DIAGONAL_UP_2,
      ELECTRIC_BOLT_DIAGONAL_UP_3,
      ELECTRIC_BOLT_DIAGONAL_UP_4
    ]
  },
  forks: {
    horizontal: ELECTRIC_FORK_HORIZONTAL,
    vertical: ELECTRIC_FORK_VERTICAL,
    diagonalDown: ELECTRIC_FORK_DIAGONAL_DOWN,
    diagonalUp: ELECTRIC_FORK_DIAGONAL_UP
  },
  step: 6,
  forkChance: 0.3,
  gapChance: 0.15,
  randomPhase: true
}

/** Three bolts strike the target from outside in, then sparks fly off. */
export const ELECTRIC_IMPACT: PixelArt = {
  key: "auto-attack/electric/impact",
  palette: ELECTRIC_PALETTE,
  frameDuration: 40,
  frames: [
    [
      ".....YWY.....",
      "....YWY......",
      "....YWYY.....",
      ".....YWWY....",
      "......YY.....",
      ".............",
      ".............",
      "..Y.......Y..",
      ".YWY.....YWY.",
      ".YWY.....YWY.",
      "YWWY.....YWWY",
      "WYY.......YYW",
      "Y...........Y"
    ],
    [
      ".....YWY.....",
      "....YWY......",
      "....YWYY.....",
      ".....YWWY....",
      ".....YWY.....",
      "....YWWWY....",
      "....YWWWY....",
      "..YYYWWWYYY..",
      ".YWWWYYYWWWY.",
      ".YWYY...YYWY.",
      "YWWY.....YWWY",
      "WYY.......YYW",
      "Y...........Y"
    ],
    [
      "......D......",
      "......Y......",
      ".............",
      "...D..D..D...",
      ".............",
      "......Y......",
      ".Y...YWY...Y.",
      "......Y......",
      "...D....D....",
      "...D.....DD..",
      "..D..........",
      "......Y.....D",
      "............."
    ],
    [
      "......D......",
      ".............",
      "..D.......D..",
      ".............",
      ".............",
      ".............",
      "D...........D",
      ".............",
      ".............",
      ".............",
      "..D.......D..",
      ".............",
      "......D......"
    ]
  ]
}
