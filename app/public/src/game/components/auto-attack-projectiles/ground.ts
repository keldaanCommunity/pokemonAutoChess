import type { PixelArt } from "./pixel-art-grid"
import type { BoltTrailArt } from "./pixel-projectile"

/**
 * GROUND auto-attack base and hit. The browns are those of the ground synergy icon (types/GROUND.svg).
 * Ground travels underground: the attack does not fly, a mound of earth runs along the ground from the
 * caster's feet to the target's, leaving a furrow of cracks and puffs of dust, and the ground quakes
 * under the target. Rock falls heavy from above; ground stays flat and wide.
 */
const GROUND_PALETTE = {
  W: "#ffffff",
  L: "#ecd2a0",
  S: "#c6964a",
  M: "#946226",
  B: "#663711"
}

/** The ground quakes under the target (white core first): a flat dust ring spreads out while clods of earth fly up and fall. */
export const GROUND_IMPACT: PixelArt = {
  key: "auto-attack/ground/impact",
  palette: GROUND_PALETTE,
  frameDuration: 55,
  frames: [
    [
      ".................",
      ".................",
      ".................",
      ".................",
      ".................",
      "........M........",
      "......M...M......",
      ".......SSS.......",
      ".....SLWWWLS.....",
      ".....SLWWWLS.....",
      ".......SSS.......",
      ".................",
      "................."
    ],
    [
      ".................",
      ".................",
      ".................",
      "........BM.......",
      ".....BM.MB.......",
      ".....MB....BM....",
      "...........MB....",
      "....BBSSSSSBB....",
      "...BSSLLLLLSSB...",
      "...BSSLLLLLSSB...",
      "....BBSSSSSBB....",
      ".................",
      "................."
    ],
    [
      "........BM.......",
      "........MB.......",
      "....BM...........",
      "....MB......BM...",
      "............MB...",
      ".................",
      "....BBBSSSBBB....",
      "..BBSS.....SSBB..",
      ".BBS.........SBB.",
      ".BBS.........SBB.",
      "..BBSS.....SSBB..",
      "....BBBSSSBBB....",
      "................."
    ],
    [
      "........M........",
      ".................",
      "...M.............",
      ".................",
      ".............M...",
      ".......MMM.......",
      "..MMM.......MMM..",
      ".MM...........MM.",
      "MM.............MM",
      "MM.............MM",
      ".MM...........MM.",
      "..MMM.......MMM..",
      ".......MMM......."
    ],
    [
      ".................",
      ".................",
      ".................",
      "........M........",
      "..M..............",
      "..............M..",
      ".................",
      ".................",
      "M...............M",
      ".................",
      "...M.........M...",
      ".................",
      "................."
    ]
  ]
}

/** The mound of earth pushing up as the wave travels; flat and symmetric, never rotated. */
export const GROUND_MOUND: PixelArt = {
  key: "auto-attack/ground/mound",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "....L......",
      "...........",
      "....LLS....",
      "...LLSSM...",
      "..LSSSMMM..",
      ".SSSMMMMMB.",
      "MMBMBMBBMBM"
    ],
    [
      "...........",
      "......L....",
      "...LLS.....",
      "..LLSSMM...",
      "..LSSMMMM..",
      ".SSMMMMMBB.",
      "MBMMBMBMBBM"
    ],
    [
      "...L....S..",
      "...........",
      "....LS.....",
      "...LSSMM...",
      "..LSSSMMB..",
      ".SSMMMMBMB.",
      "MMBMBBMBMBM"
    ]
  ]
}

/** The ground cracks open at the caster's feet and dust rises; no white. */
export const GROUND_LAUNCH: PixelArt = {
  key: "auto-attack/ground/launch",
  palette: GROUND_PALETTE,
  frameDuration: 40,
  frames: [
    [".........", "....B....", "..BBMBB..", "....B....", "........."],
    ["..L...L..", ".B..B..B.", "BBMMSMMBB", ".B..B..B.", "........."],
    [".L.....L.", "L..S.S..L", ".M.....M.", ".........", "........."]
  ]
}

/** Dust kicked up beside the furrow. */
export const GROUND_DUST: PixelArt = {
  key: "auto-attack/ground/dust",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [".L.", "LLL"],
    ["S.S", ".S."],
    [".S.", "..."]
  ]
}

/**
 * Furrow pieces: a 2 px trench with a dark rim on one side, a lit lip on the other and a few pebbles,
 * three irregular variants per exact grid axis, laid end to end; they linger, then fade.
 */
export const GROUND_CRACK_HORIZONTAL_1: PixelArt = {
  key: "auto-attack/ground/crack-horizontal-1",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [".L.M...", "MMMBMMM", "BBBBBBB", "BBBSBBB", "SSS.BSS", "....SL."],
    [".L.M...", "MMMBMMM", "BBBBBBB", "BBBSBBB", "SSS.BSS", "....SL."],
    [".L.M...", "MMMBMMM", "BBBBBBB", "BBBSBBB", "SSS.BSS", "....SL."],
    [".......", "...M...", "MMMMMMM", "MMM.MMM", "S.S.M.S", "....S.."],
    [".......", ".......", "M.M.MM.", "M.M...M", "....M..", "......."],
    [".......", "...S...", "S....S.", ".S.....", "....S..", "......."]
  ]
}

export const GROUND_CRACK_HORIZONTAL_2: PixelArt = {
  key: "auto-attack/ground/crack-horizontal-2",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [".....M.", "M..MMBM", "BMMBBBB", "BBBBBSB", "SBBSS.S", "LSS.L.."],
    [".....M.", "M..MMBM", "BMMBBBB", "BBBBBSB", "SBBSS.S", "LSS.L.."],
    [".....M.", "M..MMBM", "BMMBBBB", "BBBBBSB", "SBBSS.S", "LSS.L.."],
    [".......", ".....M.", "M..MMMM", "MMMMM.M", "SMM.S.S", "..S...."],
    [".......", ".......", "M...MMM", "..MM...", ".M.....", "......."],
    [".......", ".......", "S..S.SS", ".......", "..S....", "......."]
  ]
}

export const GROUND_CRACK_HORIZONTAL_3: PixelArt = {
  key: "auto-attack/ground/crack-horizontal-3",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [".M....L", "MBMM..M", "BBBBMMB", "BSBBBBB", "S.SSBBS", "..L.SS."],
    [".M....L", "MBMM..M", "BBBBMMB", "BSBBBBB", "S.SSBBS", "..L.SS."],
    [".M....L", "MBMM..M", "BBBBMMB", "BSBBBBB", "S.SSBBS", "..L.SS."],
    [".......", ".M.....", "MMMM..M", "M.MMMMM", "S.S.MMS", "....S.."],
    [".......", ".......", "MMM...M", "...MM..", ".....M.", "......."],
    [".......", ".......", "S..S..S", "..S....", ".....S.", "......."]
  ]
}

export const GROUND_CRACK_VERTICAL_1: PixelArt = {
  key: "auto-attack/ground/crack-vertical-1",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [".MBBS.", "LMBBS.", ".MBBS.", "MBBS..", ".MBBBS", ".MBBSL", ".MBBS."],
    [".MBBS.", "LMBBS.", ".MBBS.", "MBBS..", ".MBBBS", ".MBBSL", ".MBBS."],
    [".MBBS.", "LMBBS.", ".MBBS.", "MBBS..", ".MBBBS", ".MBBSL", ".MBBS."],
    ["..MMS.", "..MM..", "..MMS.", ".MM...", "..MMMS", "..MM..", "..MMS."],
    ["..MM..", "......", "..MM..", "......", "..M.M.", "..M...", "...M.."],
    ["..S...", "...S..", "......", ".S....", "....S.", "..S...", "......"]
  ]
}

export const GROUND_CRACK_VERTICAL_2: PixelArt = {
  key: "auto-attack/ground/crack-vertical-2",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [".MBBSL", "..MBBS", "..MBBS", ".MBBS.", ".MBBSL", "MBBS..", ".MBBS."],
    [".MBBSL", "..MBBS", "..MBBS", ".MBBS.", ".MBBSL", "MBBS..", ".MBBS."],
    [".MBBSL", "..MBBS", "..MBBS", ".MBBS.", ".MBBSL", "MBBS..", ".MBBS."],
    ["..MMS.", "...MM.", "...MMS", "..MM..", "..MMS.", ".MM...", "..MMS."],
    ["..M...", "....M.", "...M..", "...M..", "..M...", "..M...", "..M..."],
    ["..S...", "......", "....S.", "..S...", "......", "..S...", "..S..."]
  ]
}

export const GROUND_CRACK_VERTICAL_3: PixelArt = {
  key: "auto-attack/ground/crack-vertical-3",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [".MBBS.", "MBBS..", ".MBBSL", ".MBBS.", "..MBBS", "..MBBS", "LMBBS."],
    [".MBBS.", "MBBS..", ".MBBSL", ".MBBS.", "..MBBS", "..MBBS", "LMBBS."],
    [".MBBS.", "MBBS..", ".MBBSL", ".MBBS.", "..MBBS", "..MBBS", "LMBBS."],
    ["..MMS.", ".MM...", "..MMS.", "..MM..", "...MMS", "...MM.", "..MMS."],
    ["..M...", "..M...", "..M...", "...M..", "...M..", "....M.", "..M..."],
    ["..S...", "......", "...S..", "..S...", "......", "....S.", "..S..."]
  ]
}

export const GROUND_CRACK_DIAGONAL_DOWN_1: PixelArt = {
  key: "auto-attack/ground/crack-diagonal-down-1",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "MM......",
      "BBM....L",
      "SBB.....",
      ".BBMM...",
      ".SBBBM..",
      "..SSBBM.",
      "....SBBM",
      ".....SBB",
      "......SS"
    ],
    [
      "MM......",
      "BBM....L",
      "SBB.....",
      ".BBMM...",
      ".SBBBM..",
      "..SSBBM.",
      "....SBBM",
      ".....SBB",
      "......SS"
    ],
    [
      "MM......",
      "BBM....L",
      "SBB.....",
      ".BBMM...",
      ".SBBBM..",
      "..SSBBM.",
      "....SBBM",
      ".....SBB",
      "......SS"
    ],
    [
      "........",
      "MM......",
      "SMM.....",
      ".MM.....",
      "..MMM...",
      "..S.MM..",
      "....SMM.",
      "......MM",
      "......S."
    ],
    [
      "........",
      "MM......",
      "........",
      ".MM.....",
      "...M....",
      ".....M..",
      ".....M..",
      ".......M",
      "........"
    ],
    [
      "........",
      "S.......",
      "..S.....",
      "........",
      "..S.....",
      ".....S..",
      ".....S..",
      "........",
      "........"
    ]
  ]
}

export const GROUND_CRACK_DIAGONAL_DOWN_2: PixelArt = {
  key: "auto-attack/ground/crack-diagonal-down-2",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "MM......",
      "BBMM....",
      "SBBBM...",
      ".SSBBM..",
      "...SBB..",
      "....BBM.",
      "....SBBM",
      "L....SBB",
      "......SS"
    ],
    [
      "MM......",
      "BBMM....",
      "SBBBM...",
      ".SSBBM..",
      "...SBB..",
      "....BBM.",
      "....SBBM",
      "L....SBB",
      "......SS"
    ],
    [
      "MM......",
      "BBMM....",
      "SBBBM...",
      ".SSBBM..",
      "...SBB..",
      "....BBM.",
      "....SBBM",
      "L....SBB",
      "......SS"
    ],
    [
      "........",
      "MM......",
      "SMMM....",
      "..SMM...",
      "....MM..",
      "....MM..",
      "....SMM.",
      "......MM",
      "......S."
    ],
    [
      "........",
      "MM......",
      "..M.....",
      "....M...",
      "....M...",
      ".....M..",
      ".....M..",
      ".......M",
      "........"
    ],
    [
      "........",
      "S.......",
      "...S....",
      "...S....",
      "........",
      ".....S..",
      ".....S..",
      "........",
      "........"
    ]
  ]
}

export const GROUND_CRACK_DIAGONAL_DOWN_3: PixelArt = {
  key: "auto-attack/ground/crack-diagonal-down-3",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "MM......",
      "BBM....L",
      "SBBM....",
      ".BBBMM..",
      ".SSBBBM.",
      "...SSBB.",
      ".....BBM",
      ".....SBB",
      "......SS"
    ],
    [
      "MM......",
      "BBM....L",
      "SBBM....",
      ".BBBMM..",
      ".SSBBBM.",
      "...SSBB.",
      ".....BBM",
      ".....SBB",
      "......SS"
    ],
    [
      "MM......",
      "BBM....L",
      "SBBM....",
      ".BBBMM..",
      ".SSBBBM.",
      "...SSBB.",
      ".....BBM",
      ".....SBB",
      "......SS"
    ],
    [
      "........",
      "MM......",
      "SMM.....",
      ".MMM....",
      "..SMMM..",
      "....SMM.",
      ".....MM.",
      "......MM",
      "......S."
    ],
    [
      "........",
      "M.......",
      "..M.....",
      ".M......",
      "...M.M..",
      ".....M..",
      "......M.",
      "......M.",
      "........"
    ],
    [
      "........",
      "SS......",
      "........",
      "..S.....",
      ".....S..",
      ".....S..",
      "........",
      ".......S",
      "........"
    ]
  ]
}

export const GROUND_CRACK_DIAGONAL_UP_1: PixelArt = {
  key: "auto-attack/ground/crack-diagonal-up-1",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "......MM",
      ".....MBB",
      "....MBBS",
      "..MMBBS.",
      ".MBBBS..",
      ".BBSS...",
      "MBB.....",
      "BBS.....",
      "SS......"
    ],
    [
      "......MM",
      ".....MBB",
      "....MBBS",
      "..MMBBS.",
      ".MBBBS..",
      ".BBSS...",
      "MBB.....",
      "BBS.....",
      "SS......"
    ],
    [
      "......MM",
      ".....MBB",
      "....MBBS",
      "..MMBBS.",
      ".MBBBS..",
      ".BBSS...",
      "MBB.....",
      "BBS.....",
      "SS......"
    ],
    [
      "........",
      "......MM",
      ".....MM.",
      "....MMS.",
      "..MMM...",
      ".MM.S...",
      ".MM.....",
      "MM......",
      "SS......"
    ],
    [
      "........",
      ".......M",
      ".....M..",
      ".....M..",
      "...M....",
      ".MM.....",
      "........",
      "MM......",
      "........"
    ],
    [
      "........",
      "........",
      ".....S..",
      ".....S..",
      "..S.....",
      "........",
      "..S.....",
      "S.......",
      "........"
    ]
  ]
}

export const GROUND_CRACK_DIAGONAL_UP_2: PixelArt = {
  key: "auto-attack/ground/crack-diagonal-up-2",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "......MM",
      ".....MBB",
      "....MBBS",
      "....BBS.",
      "...MBB..",
      ".MMBBS..",
      "MBBBS...",
      "BBSS....",
      "SS......"
    ],
    [
      "......MM",
      ".....MBB",
      "....MBBS",
      "....BBS.",
      "...MBB..",
      ".MMBBS..",
      "MBBBS...",
      "BBSS....",
      "SS......"
    ],
    [
      "......MM",
      ".....MBB",
      "....MBBS",
      "....BBS.",
      "...MBB..",
      ".MMBBS..",
      "MBBBS...",
      "BBSS....",
      "SS......"
    ],
    [
      "........",
      "......MM",
      ".....MM.",
      "....MMS.",
      "....MM..",
      "...MM...",
      ".MMMS...",
      "MM......",
      "SS......"
    ],
    [
      "........",
      ".......M",
      ".....M..",
      ".....M..",
      "....M...",
      "....M...",
      "..M.....",
      "MM......",
      "........"
    ],
    [
      "........",
      "........",
      ".....S..",
      ".....S..",
      "........",
      "...S....",
      "...S....",
      "S.......",
      "........"
    ]
  ]
}

export const GROUND_CRACK_DIAGONAL_UP_3: PixelArt = {
  key: "auto-attack/ground/crack-diagonal-up-3",
  palette: GROUND_PALETTE,
  frameDuration: 60,
  frames: [
    [
      "......MM",
      ".....MBB",
      ".....BBS",
      "...MMBB.",
      ".MMBBBS.",
      ".BBBSS..",
      "MBBS....",
      "BBS.....",
      "SS......"
    ],
    [
      "......MM",
      ".....MBB",
      ".....BBS",
      "...MMBB.",
      ".MMBBBS.",
      ".BBBSS..",
      "MBBS....",
      "BBS.....",
      "SS......"
    ],
    [
      "......MM",
      ".....MBB",
      ".....BBS",
      "...MMBB.",
      ".MMBBBS.",
      ".BBBSS..",
      "MBBS....",
      "BBS.....",
      "SS......"
    ],
    [
      "........",
      "......MM",
      ".....MM.",
      ".....MM.",
      "...MMMS.",
      ".MMM....",
      ".MMS....",
      "MM......",
      "SS......"
    ],
    [
      "........",
      "......M.",
      "......M.",
      ".....M..",
      "...M.M..",
      ".M......",
      "..M.....",
      "M.......",
      "........"
    ],
    [
      "........",
      ".......S",
      "........",
      ".....S..",
      ".....S..",
      "..S.....",
      "........",
      "SS......",
      "........"
    ]
  ]
}

export const GROUND_FURROW: BoltTrailArt = {
  pieces: {
    horizontal: [
      GROUND_CRACK_HORIZONTAL_1,
      GROUND_CRACK_HORIZONTAL_2,
      GROUND_CRACK_HORIZONTAL_3
    ],
    vertical: [
      GROUND_CRACK_VERTICAL_1,
      GROUND_CRACK_VERTICAL_2,
      GROUND_CRACK_VERTICAL_3
    ],
    diagonalDown: [
      GROUND_CRACK_DIAGONAL_DOWN_1,
      GROUND_CRACK_DIAGONAL_DOWN_2,
      GROUND_CRACK_DIAGONAL_DOWN_3
    ],
    diagonalUp: [
      GROUND_CRACK_DIAGONAL_UP_1,
      GROUND_CRACK_DIAGONAL_UP_2,
      GROUND_CRACK_DIAGONAL_UP_3
    ]
  },
  step: 6
}
