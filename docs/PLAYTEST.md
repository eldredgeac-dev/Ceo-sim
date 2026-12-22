# Playtest notes

Newest first. Alex's words stay as he said them; the fix list under them is Claude's reading.
Tick an item when it's merged, with the PR number. Don't delete old entries.

## 2026-12-22: first fresh-critic pass (a reviewing agent, not Alex)

Seed 7, Year 2, rechecked on main after PR #14. "Seen in code" means the cause was confirmed.

**Confusing**
- [ ] Guidance: the "To plan" card says "26% chance you beat it" and "A coin flip on beating it." Seen in code: the
      phrase is fixed text in `game/call.ts`, so it ignores the real odds. Check the other three guides too.
- [ ] What moved the stock: PR #13 fixed the grammar, but the headline still quotes a card title ("The news 'Investor
      day: set a target?' lifted the stock"). Give each decision a short past-tense name.
- [x] What moved the stock: the headline credits the investor day, but no bar on the screen names it. The big bar is
      "Sentiment and luck, NOT YOU" at +7.6, while "Your decisions at work" gives the investor day +6.1% on the stock.
      Say on both screens whether it was a choice, whose (the CFO, on autopilot), and by how much.
      Done in the strategy-depth PR: Investor Day has its own bar.
- [x] The investor day changed sales, EPS and margin by nothing, yet it led the quarter's stock move. Decide whether a
      promise should move the stock that much.
      Done in the strategy-depth PR: that card is gone; targets now earn or lose their premium when they are judged.
- [ ] A new game doesn't say who you are, what's wrong with the company or how you win. Open turn one with that, and
      mark one decision "Start here."

**Smaller**
- [ ] "Your decisions at work": cut the six-line intro to one line; fix "adjusted eps" and "r&d" in lower case.
- [ ] Decision card: "lift EPS per share" (`game/cards.ts`) repeats itself; "Keep it" should name what is kept.
- [ ] Guidance: line up the odds and the stock move as two numbers on every card.
- [ ] Briefing: the "COO's pick" tag wraps and runs into "Electronics" when folded.
