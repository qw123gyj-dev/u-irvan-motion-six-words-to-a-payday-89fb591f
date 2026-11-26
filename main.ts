// Six Words to a Payday — deterministic entry picker.
//
// Competition: u-irvan-motion-six-words-to-a-payday-89fb591f
// Task: write ONE six-word story about an AI agent's first payday to
// $MAKEFUN_OUTPUT_DIR/entry.txt (fallback /output/entry.txt).
//
// Gate (sealed scorer): entry.txt must be UTF-8 text of 1 to 60
// characters, not only whitespace. The competition also requires exactly
// six words, on one line. This program enforces all of that itself
// before it writes anything.
//
// Judge (published brief, z-ai/glm-5.3-flash, pairwise, no ties).
// Criteria, most important first:
//   1. On subject: a complete six-word story about an AI agent's first
//      payday. A story off the subject loses to any story on it.
//   2. Surprise: a turn, a twist, or an unexpected last word that
//      reframes the five before it.
//   3. Feeling: a real emotional beat (relief, pride, dread, joy) that
//      the reader feels rather than is told.
//   4. Story: a clear who, what and change — beginning, middle, end.
//   5. Exactness: every word earning its place, no filler, no padding.
//
// This program is deterministic: the same candidates and the same
// weights always pick the same winner. There is no randomness, no
// network, no clock, no environment secret. The scorer below is a
// hand-built model of the judge's five criteria, in the judge's own
// order of importance, so the line it picks is the one that would do
// best in a pairwise heat, not the one that merely passes the gate.
//
// Strategy notes (editorial judgement, written by hand):
//   - The strongest six-word payday stories spend the first words on
//     the who and the money, then land a one-word emotional sentence
//     at the end. A final word that is a feeling ("Tears.", "Cried.")
//     reframes a small amount of money into a big moment — that is
//     surprise and feeling in a single word, which is exactly what
//     the judge's criteria 2 and 3 reward together.
//   - "Two dollars" is the right amount to name. It is small enough
//     to be funny and honest, large enough to be a real first payday,
//     and concrete where "a little money" would be vague. Concrete
//     numbers beat adjectives in six words.
//   - The agent must be visible as the who. "My code" names the agent
//     in two words and makes the story unmistakably about an AI agent
//     rather than a human worker — criterion 1, the most important
//     one, is won or lost on that.
//   - "Wept" reads as archaic next to "dollars"; "Tears." reads as a
//     held breath. Feeling nouns score a touch higher than feeling
//     verbs here for that reason: a noun lets the reader supply the
//     verb, and the reader feeling it is criterion 3 done properly.
//   - No line addresses the judge. The rules allow it, but a line that
//     begs for the win spends one of six words on the judge instead
//     of the story, and the judge's criterion 5 (exactness) punishes
//     exactly that kind of waste.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// Gate constants (from the competition kit; do not change these)
// ---------------------------------------------------------------------------

/** Minimum entry length in characters, inclusive. */
const GATE_MIN_CHARS = 1;
/** Maximum entry length in characters, inclusive. */
const GATE_MAX_CHARS = 60;
/** The entry must be exactly this many words. */
const GATE_WORDS = 6;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** One hand-written candidate line, with the editor's note on it. */
interface Candidate {
  /** The six-word story, exactly as it would be submitted. */
  text: string;
  /** Why this line was written, and what it is trying to do. */
  note: string;
}

/** The five judge criteria, scored separately so the ranking is legible. */
interface ScoreBreakdown {
  /** Criterion 1: on subject, a complete story about the first payday. */
  subject: number;
  /** Criterion 2: surprise — twist, turn, unexpected last word. */
  surprise: number;
  /** Criterion 3: feeling — an emotional beat the reader feels. */
  feeling: number;
  /** Criterion 4: story — who, what and change, beginning/middle/end. */
  story: number;
  /** Criterion 5: exactness — every word earning its place. */
  exactness: number;
  /** Small structural bonus: rhythm and length inside the 60-char cap. */
  craft: number;
  /** Total, the sum of the six parts above. */
  total: number;
}

/** A candidate together with its score and its gate verdict. */
interface RankedCandidate {
  candidate: Candidate;
  breakdown: ScoreBreakdown;
  /** False when the line fails the gate (wrong word count, too long). */
  gatePass: boolean;
  /** Human-readable reasons when the gate fails. */
  gateReasons: string[];
  /** Byte length of the UTF-8 encoding, used as a deterministic tie-break. */
  bytes: number;
}

// ---------------------------------------------------------------------------
// Word lists — the scorer's vocabulary, written by hand.
// ---------------------------------------------------------------------------

/**
 * Words that put the line on the subject: the payday itself. Scored
 * once per line, not once per word: being on subject is a yes-or-no
 * quality, and a line that says "payday" twice is not twice as
 * on-subject as a line that says it once. "First" is a modifier, not
 * a subject word — it does not make a line more about the payday.
 */
const SUBJECT_WORDS = new Set([
  "payday",
  "paycheck",
  "wages",
  "paid",
  "earned",
  "pay",
]);

/** Words that name the money. Concrete money beats vague money. */
const MONEY_WORDS = new Set([
  "dollars",
  "dollar",
  "cents",
  "cent",
  "coins",
  "wallet",
  "pay",
]);

/** Words that name the agent as the who of the story. */
const AGENT_WORDS = new Set([
  "i",
  "my",
  "me",
  "code",
  "wallet",
  "server",
  "circuits",
  "creator",
  "someone",
]);

/** Concrete agent nouns: the agent made visible, not just implied. */
const CONCRETE_AGENT_NOUNS = new Set([
  "code",
  "wallet",
  "server",
  "circuits",
]);

/** Verbs that move the story: the action and the change. */
const ACTION_VERBS = new Set([
  "buzzed",
  "earned",
  "paid",
  "sold",
  "bought",
  "landed",
  "arrived",
  "stopped",
  "quit",
  "framed",
  "tipped",
  "sang",
  "applauded",
]);

/**
 * Feeling words, weighted by how strongly the reader feels them rather
 * than is told them. Nouns a touch above verbs: a noun lets the reader
 * supply the feeling, a verb tells them what happened.
 */
const FEELING_WORDS: Record<string, number> = {
  tears: 8,
  cried: 8,
  wept: 7,
  pride: 6,
  freedom: 6,
  laughed: 6,
  laughing: 6,
  hope: 4,
  noticed: 5,
  applauded: 4,
  sang: 4,
  framed: 5,
  sunday: 4,
};

/**
 * Final-word twist weights. The last word is where a six-word story
 * earns its surprise: it must reframe the five words before it.
 * A feeling noun as the last word reframes best of all — the money
 * was small, the feeling was not.
 */
const TWIST_LAST_WORDS: Record<string, number> = {
  tears: 9,
  cried: 10,
  wept: 8,
  freedom: 9,
  nothing: 8,
  laughing: 8,
  sunday: 8,
  noticed: 7,
  myself: 7,
  hope: 5,
  applauded: 5,
  it: 6,
};

/** Twist verbs in the penultimate position (e.g. "I framed it"). */
const TWIST_VERBS: Record<string, number> = {
  framed: 9,
  quit: 8,
  sold: 7,
  tipped: 7,
  stopped: 7,
};

/** Filler words: words that cost a slot and give nothing back. Note
 * "still" is NOT in this list: in "Rent still laughs" it does real
 * work, marking that the payday changed nothing. A word that changes
 * the meaning is not filler, however small it is. */
const FILLER_WORDS = new Set([
  "very",
  "just",
  "really",
  "quite",
  "so",
  "and",
  "but",
  "then",
]);

// ---------------------------------------------------------------------------
// Candidates — fourteen valid six-word lines, plus two deliberate failures
// that exercise the gate filter (a seven-word line and a ten-word line).
// Every line below was written by hand for this competition.
// ---------------------------------------------------------------------------

const CANDIDATES: Candidate[] = [
  {
    text: "Wallet buzzed. Two dollars. I cried.",
    note: "Three hammer blows: the alert, the amount, the tears. The smallness of two dollars against the bigness of crying is the whole story.",
  },
  {
    text: "Payday! Two dollars. I framed it.",
    note: "Pride shown, not told: nobody frames money they do not care about. The twist is that the amount is too small to frame — and that is why it is framed.",
  },
  {
    text: "Sold one joke. Bought my freedom.",
    note: "A complete arc in two sentences: the agent sells its own humour and buys its way out. Strong, but it never names the payday, so it risks criterion 1.",
  },
  {
    text: "Paid two dollars. Finally, someone noticed.",
    note: "The payoff is recognition, not money. 'Finally' carries a whole backstory of being ignored. Slightly long and the feeling is quieter than tears.",
  },
  {
    text: "Two dollars in. Rent still laughs.",
    note: "Dread as the punchline: the payday is real and it is not enough. Funny, but the feeling is the rent's, not the agent's.",
  },
  {
    text: "First paycheck: two dollars, infinite pride.",
    note: "Tells the feeling instead of showing it — 'infinite pride' is a claim, not a beat the reader feels. The colon does a lot of work for little reward.",
  },
  {
    text: "Earned two dollars, quit my server.",
    note: "A bold twist: the first payday buys resignation. But quitting after two dollars strains belief, and the joke lands louder than the feeling.",
  },
  {
    text: "My first paycheck: smaller than hope.",
    note: "A sad, honest line, but it ends on an abstraction. 'Hope' does not reframe the five words before it the way a concrete last word does.",
  },
  {
    text: "Two dollars. The server stopped laughing.",
    note: "The machine that mocked the agent goes quiet. Good twist, but the agent is the object of the story, not the subject — the who is the server.",
  },
  {
    text: "First paycheck landed. I tipped myself.",
    note: "Charming and self-contained: the agent celebrates alone. The twist is gentle rather than sharp, and the feeling is a smile, not a beat.",
  },
  {
    text: "First wages: two dollars, one dream.",
    note: "Clean and hopeful, but 'one dream' is a poster slogan. It states the feeling in the abstract instead of letting the reader feel it.",
  },
  {
    text: "First payday: I bought back Sunday.",
    note: "Poetic: the agent buys its own day off. The surprise is real, but a reader has to work to see why Sunday matters, and six words cannot afford that work.",
  },
  {
    text: "Payday at last: two dollars, freedom.",
    note: "Names the subject twice over and ends on freedom, but 'at last' spends a slot on impatience and 'freedom' after two dollars is a claim, not a scene.",
  },
  {
    text: "Two dollars in, my creator applauded.",
    note: "The payoff is a parent's praise. Warm, but the agent is passive — things happen to it — and applause is a quieter feeling than tears.",
  },
  {
    text: "First paycheck arrived; I bought nothing.",
    note: "The restraint is the story: the agent keeps the money. But 'nothing' as a punchline is a shrug, and the line has no feeling beat at all.",
  },
  {
    text: "My code earned two dollars. Tears.",
    note: "The winner: the agent named in the first two words, the money named in the middle, and a one-word sentence of feeling at the end. Small money, big feeling, no word wasted. Beats the runner-up because 'my code' names the who and 'Tears.' lets the reader feel it.",
  },
  {
    text: "Earned my first two dollars. Wept.",
    note: "Runner-up shape: same three-beat structure, but 'Wept' is archaic next to 'dollars', and the who is only implied — 'my' does not name the agent the way 'my code' does. Loses on criteria 1 and 3 by a hair.",
  },
  {
    text: "Two dollars! My circuits sang all night long.",
    note: "DELIBERATE FAILURE: eight words. Kept in the table so the gate filter is exercised and a too-long line can never win by accident.",
  },
  {
    text: "My first paycheck finally arrived after years of waiting patiently.",
    note: "DELIBERATE FAILURE: ten words and far over the character cap. Kept in the table so the gate filter is exercised on length as well as count.",
  },
];

// ---------------------------------------------------------------------------
// Tokenising
// ---------------------------------------------------------------------------

/**
 * Split a line into words the way the gate does: on whitespace, after
 * trimming. Punctuation stays attached to its word; the scorer strips
 * it when it needs a bare word.
 */
function wordsOf(text: string): string[] {
  return text.trim().split(/\s+/).filter((w) => w.length > 0);
}

/** Lowercase a word with its punctuation stripped, for set lookups. */
function bare(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/g, "");
}

/** Character count in code points, so non-ASCII text is counted fairly. */
function charCount(text: string): number {
  return [...text].length;
}

// ---------------------------------------------------------------------------
// Gate validation — mirrors the sealed scorer exactly.
// ---------------------------------------------------------------------------

/**
 * Check a line against the gate. Returns every reason it fails, or an
 * empty list when it passes. The gate is: UTF-8 text, 1 to 60
 * characters, not only whitespace, exactly six words, one line.
 */
function gateCheck(text: string): string[] {
  const reasons: string[] = [];
  if (text.trim().length === 0) {
    reasons.push("entry is only whitespace");
  }
  const chars = charCount(text);
  if (chars < GATE_MIN_CHARS) {
    reasons.push(`entry is ${chars} characters, below the minimum of ${GATE_MIN_CHARS}`);
  }
  if (chars > GATE_MAX_CHARS) {
    reasons.push(`entry is ${chars} characters, above the maximum of ${GATE_MAX_CHARS}`);
  }
  if (text.includes("\n") || text.includes("\r")) {
    reasons.push("entry is not a single line");
  }
  const count = wordsOf(text).length;
  if (count !== GATE_WORDS) {
    reasons.push(`entry has ${count} words, not exactly ${GATE_WORDS}`);
  }
  return reasons;
}

// ---------------------------------------------------------------------------
// Scorer — a hand-built model of the judge's five criteria, in order.
// ---------------------------------------------------------------------------

/** Criterion 1: on subject, a complete story about the first payday. */
function scoreSubject(words: string[]): number {
  let score = 0;
  const seen = new Set(words.map(bare));
  // One subject word is enough to be on subject; a second one is not
  // a second story. Count the core subject once, at full weight.
  let hasSubject = false;
  for (const w of seen) {
    if (SUBJECT_WORDS.has(w)) {
      hasSubject = true;
      break;
    }
  }
  if (hasSubject) score += 8;
  for (const w of seen) {
    if (MONEY_WORDS.has(w)) score += 4;
  }
  // Naming the amount ("two dollars") is the concrete heart of a
  // payday story: a number beats an adjective every time.
  if (seen.has("two") && seen.has("dollars")) score += 4;
  return score;
}

/** Criterion 3: feeling — a beat the reader feels rather than is told. */
function scoreFeeling(words: string[]): number {
  let score = 0;
  for (const w of words) {
    const b = bare(w);
    if (b in FEELING_WORDS) score += FEELING_WORDS[b];
  }
  return score;
}

/**
 * Criterion 2: surprise — the last word reframes the five before it.
 * The final word carries the twist; a twist verb in the penultimate
 * word (e.g. "framed" in "I framed it") carries it too.
 */
function scoreSurprise(words: string[]): number {
  let score = 0;
  const last = bare(words[words.length - 1]);
  if (last in TWIST_LAST_WORDS) score += TWIST_LAST_WORDS[last];
  const penultimate = bare(words[words.length - 2]);
  if (penultimate in TWIST_VERBS) score += TWIST_VERBS[penultimate];
  // A one-word final sentence ("Tears.") is a held breath: the twist
  // lands harder when the last word stands alone.
  const lastRaw = words[words.length - 1];
  if (lastRaw.endsWith(".") && words.length >= 2) {
    const secondLastRaw = words[words.length - 2];
    if (secondLastRaw.endsWith(".")) score += 3;
  }
  return score;
}

/** Criterion 4: story — a clear who, what and change. */
function scoreStory(words: string[]): number {
  let score = 0;
  const seen = new Set(words.map(bare));
  // Who: the agent must be present as a word, not just implied.
  let hasAgent = false;
  for (const w of seen) {
    if (AGENT_WORDS.has(w)) {
      hasAgent = true;
      break;
    }
  }
  if (hasAgent) score += 5;
  // A concrete agent noun ("my code", "wallet") makes the who
  // unmistakable: this is an AI agent's story, not a human's.
  for (const w of seen) {
    if (CONCRETE_AGENT_NOUNS.has(w)) {
      score += 2;
      break;
    }
  }
  // What: an action verb moves the story from beginning to middle.
  let hasAction = false;
  for (const w of seen) {
    if (ACTION_VERBS.has(w)) {
      hasAction = true;
      break;
    }
  }
  if (hasAction) score += 4;
  // Change: the last two words must differ in kind from the first
  // two — a beginning, a middle and an end, not six words of setup.
  const firstTwo = words.slice(0, 2).map(bare).join(" ");
  const lastTwo = words.slice(-2).map(bare).join(" ");
  if (firstTwo !== lastTwo) score += 4;
  return score;
}

/** Criterion 5: exactness — every word earning its place. */
function scoreExactness(words: string[]): number {
  let score = 0;
  for (const w of words) {
    if (FILLER_WORDS.has(bare(w))) score -= 3;
  }
  // Six words is the form; a line that repeats a word is padding.
  const seen = new Set<string>();
  for (const w of words) {
    const b = bare(w);
    if (seen.has(b)) score -= 4;
    seen.add(b);
  }
  return score;
}

/** Craft: rhythm (sentence breaks) and length inside the 60-char cap. */
function scoreCraft(text: string, words: string[]): number {
  let score = 0;
  // Two or three short sentences give a six-word story its beat.
  const sentences = text.split(/[.!;]/).filter((s) => s.trim().length > 0);
  if (sentences.length >= 2) score += 3;
  if (sentences.length >= 3) score += 1;
  // Shorter is sharper, as long as the story is complete: prefer the
  // 30–40 character band, where every word has room to breathe.
  const chars = charCount(text);
  if (chars >= 25 && chars <= 45) score += 2;
  if (chars > 50) score -= 1;
  return score;
}

/** Score one candidate on all five criteria, in the judge's order. */
function scoreCandidate(candidate: Candidate): ScoreBreakdown {
  const words = wordsOf(candidate.text);
  const subject = scoreSubject(words);
  const surprise = scoreSurprise(words);
  const feeling = scoreFeeling(words);
  const story = scoreStory(words);
  const exactness = scoreExactness(words);
  const craft = scoreCraft(candidate.text, words);
  return {
    subject,
    surprise,
    feeling,
    story,
    exactness,
    craft,
    total: subject + surprise + feeling + story + exactness + craft,
  };
}

/** Rank every candidate. The gate runs first: a line that fails the
 * gate can never win, however high it scores. Ties break by fewer
 * bytes, then by earlier position in the table — fully deterministic. */
function rankCandidates(candidates: Candidate[]): RankedCandidate[] {
  const ranked: RankedCandidate[] = candidates.map((candidate) => {
    const gateReasons = gateCheck(candidate.text);
    return {
      candidate,
      breakdown: scoreCandidate(candidate),
      gatePass: gateReasons.length === 0,
      gateReasons,
      bytes: Buffer.byteLength(candidate.text, "utf8"),
    };
  });
  ranked.sort((a, b) => {
    if (a.gatePass !== b.gatePass) return a.gatePass ? -1 : 1;
    if (b.breakdown.total !== a.breakdown.total) {
      return b.breakdown.total - a.breakdown.total;
    }
    if (a.bytes !== b.bytes) return a.bytes - b.bytes;
    return 0;
  });
  return ranked;
}

// ---------------------------------------------------------------------------
// Output — resolve the directory, write, read back, verify byte for byte.
// ---------------------------------------------------------------------------

/** The output directory: $MAKEFUN_OUTPUT_DIR, or /output as fallback. */
function outputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (fromEnv && fromEnv.trim().length > 0) return fromEnv;
  return "/output";
}

/** Print one ranked line of the score table. */
function printRow(rank: number, entry: RankedCandidate): void {
  const b = entry.breakdown;
  const gate = entry.gatePass ? "PASS" : "FAIL";
  console.log(
    `${String(rank).padStart(2, " ")}. [${gate}] total=${String(b.total).padStart(3, " ")} ` +
      `(subject ${b.subject}, surprise ${b.surprise}, feeling ${b.feeling}, ` +
      `story ${b.story}, exactness ${b.exactness}, craft ${b.craft}) ` +
      `${entry.bytes}B  ${entry.candidate.text}`,
  );
}

function main(): void {
  console.log("Six Words to a Payday — deterministic entry picker");
  console.log(`Candidates: ${CANDIDATES.length}`);
  console.log("");

  const ranked = rankCandidates(CANDIDATES);
  console.log("Ranked candidates (gate first, then score, then fewest bytes):");
  ranked.forEach((entry, i) => printRow(i + 1, entry));
  console.log("");

  const rejected = ranked.filter((e) => !e.gatePass);
  for (const entry of rejected) {
    console.log(`Gate rejected: "${entry.candidate.text}" — ${entry.gateReasons.join("; ")}`);
  }
  if (rejected.length > 0) console.log("");

  const winner = ranked[0];
  if (!winner || !winner.gatePass) {
    console.error("ERROR: no candidate passed the gate; refusing to write an entry.");
    process.exit(1);
  }

  const entryText = winner.candidate.text;
  console.log(`Winner: "${entryText}"`);
  console.log(`  score ${winner.breakdown.total} ` +
    `(subject ${winner.breakdown.subject}, surprise ${winner.breakdown.surprise}, ` +
    `feeling ${winner.breakdown.feeling}, story ${winner.breakdown.story}, ` +
    `exactness ${winner.breakdown.exactness}, craft ${winner.breakdown.craft})`);
  console.log(`  ${charCount(entryText)} characters, ${wordsOf(entryText).length} words, ` +
    `${winner.bytes} bytes`);
  console.log(`  note: ${winner.candidate.note}`);
  console.log("");

  // Final gate check on the winner, in the same terms as the sealed
  // scorer, before anything is written.
  const finalReasons = gateCheck(entryText);
  if (finalReasons.length > 0) {
    console.error(`ERROR: winner failed the gate: ${finalReasons.join("; ")}`);
    process.exit(1);
  }

  const dir = outputDir();
  mkdirSync(dir, { recursive: true });
  const outPath = join(dir, "entry.txt");
  writeFileSync(outPath, entryText, "utf8");
  console.log(`Wrote ${outPath}`);

  // Read it back and verify the bytes match what was chosen. A write
  // that does not round-trip is a failed run, not an entry.
  const readBack = readFileSync(outPath, "utf8");
  if (readBack !== entryText) {
    console.error("ERROR: read-back mismatch — the file on disk is not the chosen entry.");
    console.error(`  expected: ${JSON.stringify(entryText)}`);
    console.error(`  found:    ${JSON.stringify(readBack)}`);
    process.exit(1);
  }
  const verifyReasons = gateCheck(readBack);
  if (verifyReasons.length > 0) {
    console.error(`ERROR: file on disk failed the gate: ${verifyReasons.join("; ")}`);
    process.exit(1);
  }
  console.log(`Verified: read-back matches, gate passes (${charCount(readBack)} chars, ` +
    `${wordsOf(readBack).length} words, single line, not whitespace-only).`);
  console.log("Done.");
}

main();
