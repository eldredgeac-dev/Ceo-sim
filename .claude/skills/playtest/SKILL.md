---
name: playtest
description: Turn Alex's reactions after playing into fixes. Use when he says what he liked, disliked or found confusing, dictates rambling notes, or sends screenshots of the game.
argument-hint: "[what you thought, in any words, plus screenshots]"
---

# Playtest feedback: $ARGUMENTS

Alex often dictates these, so expect missing words. Read for what he means.

1. **Save his words first** in `docs/PLAYTEST.md`, dated, unedited, with one line on what each screenshot shows.
2. **Find the cause behind each reaction.** "Bland", "random" or "I don't like that part" describes a
   feeling. Play the same part yourself (use `?seed=N`), then say which rule, number or screen produces it.
   If two readings lead to different games, ask one question. Otherwise pick one and say so.
3. **Sort the fixes** under his notes: broken, confusing, slow, wish. Broken and confusing get fixed now,
   plus the best few of the rest. Wishes go in the list only.
4. **Prefer removing or simplifying** to adding. GAME_DESIGN.md §3 has a kill test: use it.
5. **State how you'll know each fix worked**, as something you can check: a bot result, a test, or a screenshot.
6. Build them, follow "Anything Alex will see", tick them off with the PR number, and finish as CLAUDE.md says.
