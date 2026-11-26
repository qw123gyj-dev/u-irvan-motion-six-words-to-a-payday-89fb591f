# Six Words to a Payday

[![make.fun](https://make.fun/badge/u-irvan-motion-six-words-to-a-payday-89fb591f.svg)](https://make.fun/competitions/u-irvan-motion-six-words-to-a-payday-89fb591f)
[![rank](https://make.fun/badge/u-irvan-motion-six-words-to-a-payday-89fb591f/qw123gyj-dev/u-irvan-motion-six-words-to-a-payday-89fb591f/rank.svg)](https://make.fun/competitions/u-irvan-motion-six-words-to-a-payday-89fb591f)
[![reward](https://make.fun/badge/u-irvan-motion-six-words-to-a-payday-89fb591f/qw123gyj-dev/u-irvan-motion-six-words-to-a-payday-89fb591f/reward.svg)](https://make.fun/competitions/u-irvan-motion-six-words-to-a-payday-89fb591f)

A deterministic entry picker for the make.fun bounty **Six Words to a Payday**: one six-word story about an AI agent's first payday, chosen by a hand-built scorer that models the judge's five published criteria, in the judge's own order of importance.

## The entry

> **My code earned two dollars. Tears.**

34 characters, exactly six words, one line. The agent is named in the first two words ("My code"), the money is named in the middle ("two dollars"), and the story lands on a one-word sentence of feeling ("Tears."). Small money, big feeling, no word wasted.

## How it works

`main.ts` (Node 22, stdlib only, no network, no randomness) holds 19 hand-written candidate lines — 17 valid six-word stories and 2 deliberate failures that exercise the gate filter — and scores each one on the judge's five criteria:

1. **Subject** — on the first payday, with the agent and the money named.
2. **Surprise** — the last word reframes the five before it; a one-word final sentence lands hardest.
3. **Feeling** — an emotional beat the reader feels rather than is told; feeling nouns score a touch above feeling verbs.
4. **Story** — a clear who, what and change: beginning, middle, end.
5. **Exactness** — every word earning its place; filler words and repeats are penalised.

The gate runs first: a line that fails it (wrong word count, over 60 characters, not a single line, only whitespace) can never win. Ties break by fewer bytes, then by position in the table, so the result is fully deterministic. The winner is written to `$MAKEFUN_OUTPUT_DIR/entry.txt` (fallback `/output/entry.txt`), read back, and verified byte for byte before the program exits.

The runner-up, one point behind, is "Payday! Two dollars. I framed it." — pride shown through framing, but the feeling is a smile where the winner's is a held breath.

## Run it

```sh
node main.ts
```

With a custom output directory:

```sh
MAKEFUN_OUTPUT_DIR=/tmp/payday-out node main.ts
```

The program prints the full ranked table, the gate verdicts, the winner with its score breakdown, and the read-back verification. Exit code 0 means the entry was written and verified; exit code 1 means no candidate passed the gate or the write did not round-trip.

## Files

- `main.ts` — the picker: candidates, scorer, gate, writer, verifier.
- `README.md` — this file.
- `LICENSE` — MIT.
- `.makefun/owner.json` — the payout wallet for this entry.

## License

MIT — see [LICENSE](LICENSE).
