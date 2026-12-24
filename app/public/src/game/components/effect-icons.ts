import {
  EffectEnum,
  type EnvironmentalEffect
} from "../../../../types/enum/Effect"
import type { PixelArt } from "./auto-attack-projectiles/pixel-art-grid"

/** Around the numbers, the texts and the icons shown in a fight. */
export const OUTLINE_COLOR = "#1a1423"

export const getEffectIconKey = (effect: string) => `effect-${effect}`

/**
 * An icon as tall as the digits it comes with, outline included. It has the colors of its effect, not the
 * one of the number: a bolt or a spike in the same color reads as one more digit.
 */
const icon = (
  effect: EnvironmentalEffect,
  palette: Record<string, string>,
  frame: string[]
): PixelArt => ({
  key: getEffectIconKey(effect),
  palette: { K: OUTLINE_COLOR, ...palette },
  frames: [frame],
  frameDuration: 100
})

/** The effects that deal damage or heal without an attacker. */
export const EFFECT_ICONS = [
  // A snowflake.
  icon(EffectEnum.HAIL, { W: "#ffffff", C: "#73c6ef" }, [
    "KKKKKKKKK",
    "KCKKCKKCK",
    "KKCKCKCKK",
    "KKKCWCKKK",
    "KCCWWWCCK",
    "KKKCWCKKK",
    "KKCKCKCKK",
    "KCKKCKKCK",
    "KKKKKKKKK"
  ]),
  // A caltrop.
  icon(EffectEnum.SPIKES, { W: "#ffffff", L: "#adb5bd", D: "#7b8c94" }, [
    "...KKK...",
    "...KWK...",
    "..KKWKK..",
    "..KWLDK..",
    ".KKWLDKK.",
    "KKWLLLDKK",
    "KWLDKWLDK",
    "KWKKKKKDK",
    "KKK...KKK"
  ]),
  // Pointed stones.
  icon(EffectEnum.STEALTH_ROCKS, { H: "#d6bd63", M: "#b58421", D: "#733900" }, [
    "...KKK...",
    "..KKHK...",
    "..KHMKK..",
    ".KKHMDKKK",
    ".KHHMDKHK",
    "KKHMMDHMK",
    "KHHMMDMDK",
    "KHMMDDMDK",
    "KKKKKKKKK"
  ]),
  // A flame.
  icon(
    EffectEnum.EMBER,
    { W: "#ffffff", Y: "#fff700", S: "#ff845a", R: "#d63900" },
    [
      "..KKK...",
      "..KRKK..",
      ".KKRRKKK",
      "KKRSRKRK",
      "KRSSSRRK",
      "KRSYYSRK",
      "KRYWWYRK",
      "KKRYYRKK",
      ".KKKKKK."
    ]
  ),
  // A whirlwind.
  icon(EffectEnum.SANDSTORM, { L: "#ecd2a0", S: "#c6964a", M: "#946226" }, [
    "KKKKKKKKK",
    "KLLLLLLSK",
    "KKSSSSMKK",
    ".KLLLLSK.",
    ".KKSSMKK.",
    "..KLLSK..",
    "..KKSMK..",
    "...KSKK..",
    "...KKK..."
  ]),
  // A lightning bolt.
  icon(
    EffectEnum.LIGHTNING_STRIKE,
    { W: "#ffffff", Y: "#fdff4a", D: "#b79a00" },
    [
      "...KKKKK",
      "..KKYYDK",
      ".KKYYDKK",
      "KKYYDKKK",
      "KYWWYYDK",
      "KKKYYDKK",
      ".KYYDKK.",
      ".KYDKK..",
      ".KKKK..."
    ]
  ),
  // A breaking wave.
  icon(
    EffectEnum.TIDAL_WAVE,
    { W: "#ffffff", L: "#8cdeff", B: "#189ce7", D: "#0063b5" },
    [
      "..KKKKKK..",
      ".KKWWWWKK.",
      "KKWLLLLWKK",
      "KWLBBKKLWK",
      "KLBBKKKWKK",
      "KLBBBKKKKK",
      "KBBBBBLLWK",
      "KDDBBBBBBK",
      "KKKKKKKKKK"
    ]
  ),
  // A skull.
  icon(EffectEnum.CURSE, { P: "#ffffff", L: "#b594de" }, [
    ".KKKKKKK.",
    "KKPPPPPKK",
    "KPPPPPPLK",
    "KPKKPKKLK",
    "KPKKPKKLK",
    "KPPPKPPLK",
    "KKPPPPLKK",
    ".KPKPKLK.",
    ".KKKKKKK."
  ])
]

/** The coin that follows a gold gain. */
export const GOLD_ICON: PixelArt = {
  key: "gold-icon",
  palette: {
    K: OUTLINE_COLOR,
    L: "#faff55",
    Y: "#ffd11a",
    O: "#d37500",
    D: "#ab5000"
  },
  frames: [
    [
      "..KKKKK..",
      ".KKLLLKK.",
      "KKLDDDOKK",
      "KLYDYDYOK",
      "KLYDDDYOK",
      "KYYDYYYOK",
      "KKYDYYOKK",
      ".KKOOOKK.",
      "..KKKKK.."
    ]
  ],
  frameDuration: 100
}
