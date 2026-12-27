import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import { assertNoProblems } from "../../test-report"
import { Language } from "../../types/enum/Language"

/**
 * Descriptions give their values in brackets: `dealing [15,30,60,100,SP]`.
 * When a value changes in the English description, every translation must
 * change with it, or players read old values in their language.
 *
 * A translation may hold more arrays than the English text (a value it gives
 * in words, such as "double damage"), never fewer. An outdated translation
 * can be deleted: the game then shows the English one.
 */

type Locale = Record<string, Record<string, unknown>>

const locale = (language: Language): Locale =>
  JSON.parse(
    readFileSync(
      join(__dirname, `../dist/client/locales/${language}/translation.json`),
      "utf8"
    )
  )

const ARRAY = /\[[^\]]*\d[^\]]*\]/g
const arrays = (text: string) =>
  (text.match(ARRAY) ?? []).map((array) => array.replace(/ /g, ""))

/** The arrays of the English text that the translation does not hold. */
function missingArrays(english: string, translation: string) {
  const left = arrays(translation)
  return arrays(english).filter((array) => {
    const i = left.indexOf(array)
    if (i === -1) return true
    left.splice(i, 1)
    return false
  })
}

test("translated descriptions give the values of the English ones", () => {
  const english = locale(Language.en)
  const sections = Object.keys(english).filter((section) =>
    section.endsWith("_description")
  )
  const outdated = Object.values(Language)
    .filter((language) => language !== Language.en)
    .flatMap((language) => {
      const translation = locale(language)
      return sections.flatMap((section) =>
        Object.entries(translation[section] ?? {}).flatMap(([key, text]) => {
          const source = english[section][key]
          if (typeof source !== "string" || typeof text !== "string") return []
          const missing = missingArrays(source, text)
          if (missing.length === 0) return []
          return [
            [
              `${language} ${section}.${key}`,
              `  English:     ${arrays(source).join(" ")}`,
              `  translation: ${arrays(text).join(" ") || "(no value)"}`,
              `  missing:     ${missing.join(" ")}`
            ].join("\n")
          ]
        })
      )
    })
  assertNoProblems(outdated, {
    what: "translated descriptions that do not give the values of the English text",
    why: "Players then read wrong values in their language. This happens when an English value changes, or when a translation is made from an old copy of the file.",
    fix: "put the English values in the translation, or delete the translation: the game then shows the English text. Each language is in app/public/dist/client/locales/<language>/translation.json."
  })
})
