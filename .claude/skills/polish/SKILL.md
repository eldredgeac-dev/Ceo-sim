---
name: polish
description: A second round on something that already works, to make it noticeably better. Use when Alex says "make it better", "polish this", "it's fine but bland" or similar.
argument-hint: "[screen or feature]"
---

# Second round: $ARGUMENTS

It works already. The job is quality, not new features.

1. Run `npm run shots -- --out shots/before`. Give `fresh-critic` the relevant screens and ask for the worst things.
2. Turn "better" into 3 to 5 specific targets for this screen and show them to Alex in one short list. Draw on:
   - **Clear in five seconds:** the one number or choice that matters is the biggest thing on the screen.
   - **Cause and effect:** it names the choice that caused the result.
   - **Variety:** three quarters in a row don't read the same. Compare three in a row.
   - **Specific words:** real product, rival and customer names. No filler.
   - **Finished:** nothing crowded, clipped or half-empty at either size.
3. Fix the worst target first. Look again after each fix.
4. **Blind test.** Copy the before and after screenshots to `shots/ab/A-*` and `shots/ab/B-*` in an order you
   choose at random. Ask a fresh `fresh-critic` which set is better and why, without saying which is new.
   Keep a change only if it wins. If it loses, revert it and say so.
5. Two rounds at most, then finish as CLAUDE.md says. Send Alex one before and after pair.
