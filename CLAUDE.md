# The Street: rules for working in this repo

A CEO career simulator, played on a foldable iPhone (390 px folded, about 760 px unfolded).
Alex owns it, directs it from his phone, and is a hobbyist, not a programmer. Explain in plain
English. He gives you the whole problem; you own the steps.

- `GAME_DESIGN.md` is the design. Read §2 (pillars), §3 (complexity budget) and the section for your
  task, not the whole file. If you change how the game works, update that section in the same PR.
- `README.md` maps the code. `BENCHMARKS.md` holds the balance targets. `design/` holds the look.
- `docs/PLAYTEST.md` holds what Alex said after playing. Save new feedback there before you act on it.

## Start
1. `git fetch origin`, then branch from the latest `origin/main`.
2. Run `git branch -r --no-merged origin/main --sort=-committerdate`. If a branch has commits from the
   last few hours that touch the same files, another session may be working: say so first.
3. If the request contains an unfilled placeholder such as "[paste the list]", look in
   `docs/PLAYTEST.md` and GAME_DESIGN.md §16. If it isn't there, ask for it before building.
4. Say your plan in one or two sentences, then start. Ask only when a choice would change what the
   game is, or can't be undone. Otherwise choose, and list your choices at the end.

## How much to test
| Moment | Command | Time |
|---|---|---|
| While working | `npm run check` (picks the tests for what you changed) | seconds to 2 min |
| Once, before the PR | `npm run check -- --final` | 2.5 to 5 min |
| Only docs, comments or tooling changed | nothing | 0 |

- Run each once. Don't re-run passing tests, benchmark, or compare old and new unless Alex asks.
- **The full balance report (`npm run balance`, about 2 hours 15 minutes) isn't part of normal work**, even if a prompt
  says "rerun the balance report" out of habit. Run it once, in the background, only when the quick
  balance says a check left its target, or the work itself is about balance. It saves as it goes: if it
  stops (background jobs end at 2 hours), run the same command again. Until it finishes, don't edit
  `engine/`, `data/`, `game/` or `bots/`: a change there starts it over.
- **A balance pass gets at most two rounds of tuning.** Then stop and report what's left, even if a check still misses.
- For a bug that's hard to reproduce, or a change to saves or the engine's accounting, check as much
  as you need to.
- Add a test for a new rule or a fixed bug. Skip tests for wording and styling.
- Never hand Alex a checklist to test on his phone. Check it yourself; ask him only whether it's fun.

## Anything Alex will see
1. Run `npm run shots` and look at the screens you changed, at both sizes. Fix what looks worst.
2. For a new or reworked screen, give the `fresh-critic` agent the screenshot paths and what the screen
   is for. Don't tell it what you changed or what you think is weak.
3. Fix its "must fix" items if they're right. Judge them yourself: don't just obey another agent.
4. Two rounds at most. A wording or color fix needs step 1 only.

## Scope
Do what was asked. If you notice other work worth doing, list it at the end and leave it alone.

## Finish
Update the artifact if the game changed, rebase on `origin/main`, open a PR into main and merge it once
the final check passes. If main moved in the files you touched, run the final check again after the
rebase. Then stop and reply with:
- **What changed**, in plain English, as he'd notice it while playing.
- **Still weak or not checked.** Be honest here.
- **Choices I made** that he might want to reverse.
- **Next:** the single best next step, as one line he can paste into a new session.
