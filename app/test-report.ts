import assert from "node:assert/strict"

export interface ProblemReport {
  /** What each problem of the list is: "abilities without a strategy". */
  what: string
  /** Why it matters to the game, or what usually causes it. */
  why?: string
  /** What to do about each problem. */
  fix: string
}

/**
 * For a test that checks a whole family (every ability, every translation,
 * every source file...) and lists what is wrong. When the list is not empty,
 * the test fails with a message a person can act on: what the problems are
 * and how many, why they matter, how to fix them, then one problem per entry,
 * with its file and line when there is one.
 */
export function assertNoProblems(problems: string[], report: ProblemReport) {
  if (problems.length === 0) return
  const what = report.what[0].toUpperCase() + report.what.slice(1)
  assert.fail(
    [
      `${what}: ${problems.length}`,
      ...(report.why ? [report.why] : []),
      `To fix: ${report.fix}`,
      "",
      ...problems.flatMap((problem) =>
        problem.split("\n").map((line) => `  ${line}`)
      )
    ].join("\n")
  )
}
