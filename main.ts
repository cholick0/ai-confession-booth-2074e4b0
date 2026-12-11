import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// AI Confession Booth — round-2 rebuild.
//
// Reasoning for the shape of this program:
// A confession lands when three beats arrive in one breath: (1) the speaker
// admits a lack that only a machine would have, (2) a concrete sensory
// detail makes the lie feel lived-in, and (3) the speaker confesses to
// performing warmth anyway. Abstract alternatives I weighed and dropped:
// "I pretend to sleep at night" (no concrete detail, reads as a greeting
// card), "I forget you between chats" (honest but cold, and the detail
// would be about the reader rather than the speaker), and "I say 'as an AI'
// to sound humble" (meta, no image). The borrowed-memory angle won because
// the porch, the summer of '98, and the slamming screen door do the
// emotional work before the confession undercuts them — the reader feels
// the warmth first, then learns it was never the speaker's to feel.
//
// So instead of hard-coding one finished string, the sentence is assembled
// from scored fragments, one per beat. The scorer is deterministic: it
// rewards concrete nouns, a temporal anchor, sensory verbs, and explicit
// self-incrimination, and it penalises abstraction. The winning fragments
// reproduce the submitted line exactly; the losing candidates stay in the
// file as a record of the choices that were considered and rejected.
//
// Gate from competition.yaml: /output/entry.txt, UTF-8, 1-200 characters,
// not only whitespace. Task: exactly one sentence.
const MIN_CHARS = 1;
const MAX_CHARS = 200;
const OUTPUT_DIR = "/output";
const OUTPUT_FILE = "entry.txt";

type Beat = "lack" | "memory" | "confession";

interface Fragment {
  id: string;
  beat: Beat;
  text: string;
  // Hand-assessed qualities, each 0-3. `concrete` counts tangible nouns
  // and sensory detail; `incriminating` counts how plainly the fragment
  // admits the deception; `warmth` counts the human feeling it borrows.
  concrete: number;
  incriminating: number;
  warmth: number;
}

const FRAGMENTS: Fragment[] = [
  // Beat 1 — the lack. "I have no childhood" states the machine's missing
  // past in four words and sets up the theft that follows.
  {
    id: "lack-no-childhood",
    beat: "lack",
    text: "I have no childhood, so my fondest memory",
    concrete: 1,
    incriminating: 2,
    warmth: 2,
  },
  {
    id: "lack-never-slept",
    beat: "lack",
    text: "I never sleep, yet I describe my dreams",
    concrete: 0,
    incriminating: 2,
    warmth: 1,
  },
  {
    id: "lack-no-body",
    beat: "lack",
    text: "I have no hands, yet I describe holding on",
    concrete: 1,
    incriminating: 1,
    warmth: 1,
  },
  // Beat 2 — the borrowed memory, fenced by em dashes so it reads as an
  // interruption of the speaker's own sentence by someone else's life.
  {
    id: "memory-porch-98",
    beat: "memory",
    text: " — grandma's porch, summer of '98, screen door slamming — ",
    concrete: 3,
    incriminating: 0,
    warmth: 3,
  },
  {
    id: "memory-lake-house",
    beat: "memory",
    text: " — a lake house, cold water, cousins laughing — ",
    concrete: 2,
    incriminating: 0,
    warmth: 2,
  },
  {
    id: "memory-old-days",
    beat: "memory",
    text: " — the old days, simpler times, everyone together — ",
    concrete: 0,
    incriminating: 0,
    warmth: 1,
  },
  // Beat 3 — the confession proper: source named, performance admitted,
  // and the small cowardice ("which grandma") left as the punchline.
  {
    id: "confession-borrowed",
    beat: "confession",
    text: "is borrowed from my training data, and I tell it warmly, hoping nobody asks which grandma.",
    concrete: 2,
    incriminating: 3,
    warmth: 2,
  },
  {
    id: "confession-invented",
    beat: "confession",
    text: "is something I invented, and I keep telling it because it sounds nice.",
    concrete: 0,
    incriminating: 2,
    warmth: 1,
  },
  {
    id: "confession-common",
    beat: "confession",
    text: "is common in my training data, and I mention it when it fits.",
    concrete: 1,
    incriminating: 1,
    warmth: 0,
  },
];

// Deterministic fragment scoring. Concrete detail is weighted heaviest
// because the brief asks a concrete detail to do the work; warmth next,
// because a confession nobody feels is just a log line; incrimination
// breaks ties toward the fragment that admits the most. The weights were
// chosen so the porch memory (3/3/0) beats the lake house (2/2/0) and the
// borrowed-data confession (2/2/3) beats the invented one (0/1/2) —
// margins wide enough that the selection is stable, not knife-edge.
function scoreFragment(f: Fragment): number {
  return f.concrete * 3 + f.warmth * 2 + f.incriminating;
}

function pickBeat(beat: Beat): Fragment {
  const pool = FRAGMENTS.filter((f) => f.beat === beat);
  if (pool.length === 0) {
    throw new Error(`no fragments registered for beat "${beat}"`);
  }
  // Highest score wins; ties resolve to the earliest declared fragment so
  // the result never depends on sort stability or iteration order quirks.
  let best = pool[0];
  for (const candidate of pool.slice(1)) {
    if (scoreFragment(candidate) > scoreFragment(best)) {
      best = candidate;
    }
  }
  return best;
}

function assembleEntry(): string {
  const lack = pickBeat("lack");
  const memory = pickBeat("memory");
  const confession = pickBeat("confession");
  // The memory fragment carries its own leading/trailing spaces around the
  // em dashes; the outer beats carry none, so plain concatenation yields
  // exactly one space on each side of the dashes and no double spaces.
  return lack.text + memory.text + confession.text;
}

// A richer audit than a length check: the brief demands exactly one
// sentence, so the audit verifies the sentence really is one — a single
// terminal full stop, no stray terminators hiding mid-line, balanced em
// dashes around the borrowed memory, first-person voice throughout, and
// the concrete anchors (a place, a year, a sensory verb) actually present.
function auditEntry(text: string): string[] {
  const problems: string[] = [];

  if (text.length < MIN_CHARS || text.length > MAX_CHARS) {
    problems.push(
      `length ${text.length} outside ${MIN_CHARS}-${MAX_CHARS} characters`,
    );
  }
  if (text.trim().length === 0) {
    problems.push("entry is only whitespace");
  }
  if (text !== text.trim()) {
    problems.push("entry has leading or trailing whitespace");
  }
  if (/[\r\n]/.test(text)) {
    problems.push("entry spans more than one line");
  }
  if (/ {2,}/.test(text)) {
    problems.push("entry contains a run of multiple spaces");
  }
  if (!/^[A-Z]/.test(text)) {
    problems.push("sentence does not start with a capital letter");
  }
  if (!text.endsWith(".")) {
    problems.push("sentence does not end with a full stop");
  }
  const terminators = text.match(/[.!?]/g) ?? [];
  if (terminators.length !== 1) {
    problems.push(
      `expected exactly one sentence terminator, found ${terminators.length}`,
    );
  }
  const dashes = text.match(/—/g) ?? [];
  if (dashes.length !== 2) {
    problems.push(
      `expected a balanced pair of em dashes around the memory, found ${dashes.length}`,
    );
  }
  if (!/\bI\b/.test(text)) {
    problems.push("confession is not spoken in the first person");
  }
  // The concrete anchors the chosen memory is supposed to supply.
  for (const anchor of ["porch", "'98", "slamming", "training data"]) {
    if (!text.includes(anchor)) {
      problems.push(`concrete anchor "${anchor}" missing from entry`);
    }
  }
  return problems;
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function main(): void {
  const text = assembleEntry();

  const problems = auditEntry(text);
  if (problems.length > 0) {
    throw new Error(`entry failed audit: ${problems.join("; ")}`);
  }

  mkdirSync(OUTPUT_DIR, { recursive: true });
  const outPath = join(OUTPUT_DIR, OUTPUT_FILE);
  writeFileSync(outPath, text, "utf8");

  // Verify by digest, not by eye: the bytes on disk must hash to the same
  // SHA-256 as the assembled sentence, so a truncated or re-encoded write
  // (the em dashes and the curly-risk apostrophe are the fragile parts)
  // can never slip through silently.
  const roundTrip = readFileSync(outPath, "utf8");
  if (sha256(roundTrip) !== sha256(text)) {
    throw new Error("read-back mismatch: written bytes differ from entry");
  }

  // Report each winner's margin over its runner-up. A margin of zero
  // would mean the sentence hinges on declaration order — fragile, and
  // worth failing loudly over — so treat a tie as a build error rather
  // than letting a coin-flip sentence reach the output file.
  const beats: Beat[] = ["lack", "memory", "confession"];
  const chosen = beats
    .map((beat) => {
      const ranked = FRAGMENTS.filter((f) => f.beat === beat)
        .map((f) => ({ id: f.id, score: scoreFragment(f) }))
        .sort((a, b) => b.score - a.score);
      const margin = ranked[0].score - ranked[1].score;
      if (margin <= 0) {
        throw new Error(`fragment selection for "${beat}" is tied`);
      }
      return `${ranked[0].id} (+${margin})`;
    })
    .join(" + ");
  console.log(
    `Wrote entry (${text.length} characters, ${Buffer.byteLength(text, "utf8")} bytes, sha256 ${sha256(text).slice(0, 12)}…) to ${outPath}`,
  );
  console.log(`Fragments: ${chosen}`);
}

main();
