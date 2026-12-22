---
name: build
description: Build a milestone or a new feature from start to merged. Use when Alex asks for something new in the game, or says "next" or "what's next".
argument-hint: "[what you want, or leave empty for the next milestone]"
---

# Build: $ARGUMENTS

If nothing is named above, take the next unbuilt milestone in GAME_DESIGN.md §15, unless
`docs/PLAYTEST.md` has open "must fix" items; do those first. Say which you picked and why.

1. **Turn the request into a finish line.** Write 3 to 6 checks that would prove it works: what the
   player can now do, a number to hit, a test that must pass, what must stay the same. If Alex attached a
   sketch or screenshot, it is the target: list anything in it that doesn't match the design or the code.
   Show him the plan and the checks in under 10 lines, then start without waiting.
2. **Get a rough version working end to end**, then spend the rest of the effort improving it.
3. **Play it like he would.** Use the screenshots and drive the real screens through several quarters.
4. **Fresh eyes:** follow "Anything Alex will see" in CLAUDE.md.
5. **Go back to the checks from step 1** and mark each one met or not met, with the evidence.
6. Finish as CLAUDE.md says.
