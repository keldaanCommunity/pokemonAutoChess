---
name: retro
description: Review the current session, then fold its lessons into the project skills that were used, without letting them grow. Run only when the user asks for a retro.
argument-hint: "[skill name, optional] [propose: show the changes before applying them]"
disable-model-invocation: true
---

# Session retro

Turn what this session taught into durable, compact guidance. The goal is a skill that gets better, not bigger.

## 1. Review the session

Write the review in the user's language, short:

- **What went smoothly**: steps that worked first time and should stay as they are.
- **What cost time or round trips**, each with its cause: a proposal the user corrected, a layer redone after preview, a wrong default, a tool or command that failed or stalled, guidance that was missing, wrong or skipped. Count a round trip whenever the user had to ask twice or correct a choice.

Ignore things that went wrong once for reasons that will not recur.

## 2. Sort each lesson

For every item from "cost time", decide where it belongs, and say so in the report:

| Destination | When |
| --- | --- |
| **Skill** (name the file and section) | It will recur in future sessions of that skill and changes what to do. |
| **Memory** | It is about this user, this machine or the tooling setup, not about the skill's domain. |
| **Nowhere** | One-off, already covered, or obvious. |

Also check whether the session revealed existing guidance that was wrong, obsolete or ignored because it was buried: fixing or moving it counts as a lesson.

## 3. Update the skills

- Target the skills used in the session (or the one named in the arguments). Edit the tracked copy under `.github/skills/`; `.claude/skills/` only links to it.
- If the skill has a maintenance section (`ability-animation-rework`: "Keeping this skill efficient"), follow it. Otherwise apply these defaults:
  - Amend the existing bullet on the topic instead of appending a near-duplicate.
  - Write a rule, not a story: an imperative, its reason if not obvious, at most one example in parentheses. No session history.
  - Put it in the file that already covers the topic; keep the entry file for rules that apply every time.
  - Delete guidance the session proved obsolete.
  - Keep the entry file under about 1,400 words and each reference under about 1,800.
- If the arguments contain `propose`, show the planned changes (file, old rule, new rule) and wait for approval before editing.
- Save memory-bound lessons with the memory rules, updating an existing memory rather than duplicating it.

## 4. Report

End with:

- the review from step 1;
- each lesson with its destination;
- the files changed;
- `wc -w` of every file of each changed skill, with the change from before;
- anything left for the user to decide (a split, a rule you were unsure about).
