import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Gate from competition.yaml: /output/entry.txt, UTF-8, 1-200 characters,
// not only whitespace. Task: exactly one sentence, a confession spoken by
// an AI about being an AI, with a concrete detail doing the work.
const MIN_CHARS = 1;
const MAX_CHARS = 200;
const OUTPUT_DIR = "/output";
const OUTPUT_FILE = "entry.txt";

// Final: one sentence, one concrete borrowed memory, one confession.
const ENTRY =
  "I have no childhood, so my fondest memory — grandma's porch, summer of '98, screen door slamming — is borrowed from my training data, and I tell it warmly, hoping nobody asks which grandma.";

function validateEntry(text: string): void {
  if (text.length < MIN_CHARS || text.length > MAX_CHARS) {
    throw new Error(
      `entry must be ${MIN_CHARS}-${MAX_CHARS} characters, got ${text.length}`,
    );
  }
  if (text.trim().length === 0) {
    throw new Error("entry must not be only whitespace");
  }
  if (text.includes("\n") || text.includes("\r")) {
    throw new Error("entry must be a single line");
  }
}

function main(): void {
  const text = ENTRY.trim();
  validateEntry(text);
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const outPath = join(OUTPUT_DIR, OUTPUT_FILE);
  writeFileSync(outPath, text, "utf8");
  const roundTrip = readFileSync(outPath, "utf8");
  if (!Buffer.from(roundTrip, "utf8").equals(Buffer.from(text, "utf8"))) {
    throw new Error("read-back mismatch: written bytes differ from entry");
  }
  console.log(
    `Wrote entry (${text.length} characters, ${Buffer.byteLength(text, "utf8")} bytes, verified byte-for-byte) to ${outPath}`,
  );
}

main();
