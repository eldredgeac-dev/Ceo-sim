---
name: small
description: A quick edit such as wording, a color, a label, a typo or one number. Use when the request is one small, clear change.
argument-hint: "[the change]"
---

# Small edit: $ARGUMENTS

1. Make the change, and fix the same mistake anywhere else it appears.
2. Run `npm run check` once. If it changes a screen, look at that one:
   `npm run shots -- --only <screen>`. No critic, no new tests, no balance run.
3. Commit, open the PR and merge it. The PR's checks are the ones you just ran; skip `--final` unless you
   touched `engine/`, `game/` or `data/`.
4. Reply in two sentences: what changed, and anything you noticed but left alone.

If it turns out to be bigger than it looked, say so and switch to the `build` skill.
