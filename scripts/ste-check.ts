#!/usr/bin/env -S npx tsx
/**
 * Keep the prose in this repository inside ASD-STE100 Simplified Technical English.
 *
 * Rule 3.4 of that standard approves three modal verbs: `can`, `will`, and
 * `must`. A code review found two unapproved modals in prose that I wrote, and
 * a check of the whole repository found a third one that the review could not
 * see. Nothing enforced the rule, so the next slip lands without a sound. This
 * script turns the next slip into a red build.
 *
 * The script tests one rule: the closed list of five unapproved modals. That
 * list is a lexical fact, which is the one thing a text matcher gets right. The
 * script makes no judgement about voice, about sentence length, or about the
 * other rules of the standard. A guard that guesses is worse than no guard.
 *
 * The file list comes from `git ls-files`. A hardcoded list of directories goes
 * blind to a new directory, and blind prints the same word as clean.
 *
 * Usage:
 *   scripts/ste-check.ts --check      Exit 1 if a tracked file holds a modal.
 *   scripts/ste-check.ts --list       Print every hit, exit 0.
 *   scripts/ste-check.ts --self-test  Run the tests for this script.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import assert from "node:assert/strict";

/**
 * The five modal verbs that rule 3.4 does not approve.
 *
 * The words sit inside a backtick span, because this script reads its own
 * source with the rule that it applies to every other tracked file. A backtick
 * span is quoted technical text, which the standard exempts. The same exemption
 * carries the pattern below and every test fixture.
 */
const UNAPPROVED_MODALS = `should may might would shall`.split(" ");

/**
 * Every unapproved modal, with its contractions.
 *
 * Rule 4.2 bans contractions, and a contraction of a modal breaks both rules at
 * once. Each contraction keeps its modal whole, so an optional `n't` tail finds
 * it. One irregular form drops two letters and needs its own branch.
 */
const MODAL_PATTERN = new RegExp(
  String.raw`\b(?:(?:${UNAPPROVED_MODALS.join("|")})(?:n['’]t)?|shan['’]t)\b`,
  "gi",
);

/** The upstream vendor wrote this file. The standard covers my prose only. */
const OUT_OF_SCOPE = new Set(["README.md"]);

/** A line that opens or closes a fenced code block. */
const FENCE_LINE = /^\s*`{3,}/;

/** A backtick span on one line, such as the name of a keycode. */
const INLINE_SPAN = /(`+)[^`]*\1/g;

/** Spaces of the same length as the text, to hold every column in place. */
function blanks(text: string): string {
  return " ".repeat(text.length);
}

/**
 * Replace the quoted technical text of one file with blanks.
 *
 * A fenced code block and a backtick span are both quoted text. This function
 * blanks them instead of deleting them, so every reported line and column still
 * points at the right place in the file that a reader opens.
 *
 * @param source The whole text of one file.
 * @returns The text with each quoted span replaced by spaces of equal length.
 */
export function blankQuotedText(source: string): string {
  let inFence = false;
  return source
    .split("\n")
    .map((line) => {
      if (FENCE_LINE.test(line)) {
        inFence = !inFence;
        return blanks(line);
      }
      if (inFence) return blanks(line);
      return line.replace(INLINE_SPAN, blanks);
    })
    .join("\n");
}

/** One unapproved modal, at the place where a reader finds it. */
export interface Hit {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly word: string;
  readonly text: string;
}

/** One file to test, already read and decoded. */
export interface TextFile {
  readonly path: string;
  readonly source: string;
}

/**
 * Find every unapproved modal in one file.
 *
 * @param path The path to report, relative to the root of the repository.
 * @param source The whole text of the file.
 * @returns One hit for each unapproved modal, in file order.
 */
export function findModals(path: string, source: string): Hit[] {
  const original = source.split("\n");
  const searchable = blankQuotedText(source).split("\n");
  const hits: Hit[] = [];
  searchable.forEach((line, index) => {
    for (const match of line.matchAll(MODAL_PATTERN)) {
      hits.push({
        path,
        line: index + 1,
        column: (match.index ?? 0) + 1,
        word: match[0],
        text: original[index],
      });
    }
  });
  return hits;
}

/**
 * Find every unapproved modal in a set of files.
 *
 * @param files The files to test.
 * @returns One hit for each unapproved modal, in file order.
 * @throws If the file set is empty. A report about no files tells a reader
 *   nothing, and it looks exactly like a clean repository.
 */
export function scan(files: readonly TextFile[]): Hit[] {
  if (files.length === 0) {
    throw new Error("the file set is empty, so a clean report proves nothing");
  }
  return files.flatMap((file) => findModals(file.path, file.source));
}

// ---------------------------------------------------------------------------
// The files to test
// ---------------------------------------------------------------------------

/** Decode the bytes of a file, or answer `null` for bytes that are not text. */
function decodeText(bytes: Buffer): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Read every tracked text file, from the root of the repository.
 *
 * A read fault throws, and the throw stops the run with a non-zero exit code.
 * A guard that steps over a file it cannot read reports a clean repository for
 * the wrong reason.
 *
 * @returns The files to test, in the order that git lists them.
 */
function trackedTextFiles(): TextFile[] {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const listed = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((path) => path.length > 0);
  const files: TextFile[] = [];
  for (const path of listed) {
    if (OUT_OF_SCOPE.has(path)) continue;
    const bytes = readFileSync(join(root, path));
    if (bytes.length === 0) continue;
    const source = decodeText(bytes);
    if (source === null) continue;
    files.push({ path, source });
  }
  return files;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/**
 * One backtick, and one fence. The fixtures below build their quoted spans from
 * these two constants. A backtick that a backslash escapes ends the span of the
 * source line early, and it leaves the rest of that fixture bare to this
 * script's own check.
 */
const TICK = "`";
const FENCE = TICK.repeat(3);

const FIXTURE = "fixture.md";

/** The word of each hit in one fixture, in file order. */
function words(source: string): string[] {
  return findModals(FIXTURE, source).map((hit) => hit.word);
}

function selfTest(): void {
  // Every fixture is a string in memory. The tests therefore keep their verdict
  // after a later commit repairs the lines that this repository holds today.

  // One fixture for each of the five unapproved modals.
  assert.deepEqual(words(`The board should sleep.`), [`should`], `should fires`);
  assert.deepEqual(words(`The board may sleep.`), [`may`], `may fires`);
  assert.deepEqual(words(`The board might sleep.`), [`might`], `might fires`);
  assert.deepEqual(words(`The board would sleep.`), [`would`], `would fires`);
  assert.deepEqual(words(`The board shall sleep.`), [`shall`], `shall fires`);

  // A capital letter at the start of a sentence hides nothing.
  assert.deepEqual(words(`Would the board sleep?`), [`Would`], `a capital letter fires`);

  // A contraction breaks rule 4.2 as well as rule 3.4.
  assert.deepEqual(words(`It wouldn't sleep.`), [`wouldn't`], `a contraction fires`);
  assert.deepEqual(words(`It shouldn't sleep.`), [`shouldn't`], `a second contraction fires`);
  assert.deepEqual(words(`It shan't sleep.`), [`shan't`], `the irregular contraction fires`);

  // The three approved modals stay silent.
  const approved = `The tool can fail, and it will fail, and you must fix it.`;
  assert.deepEqual(words(approved), [], `an approved modal is silent`);

  // A word that holds a modal as a part is a different word.
  const lookAlikes = `The shoulder of the mayor is shallow, and maybe wet.`;
  assert.deepEqual(words(lookAlikes), [], `a look-alike word is silent`);

  // Quoted technical text is outside the scope of the standard.
  assert.deepEqual(words(`Read ${TICK}should${TICK} in the table.`), [], `a span is quoted`);
  const fenced = [FENCE, `let sleep = should;`, FENCE].join("\n");
  assert.deepEqual(words(fenced), [], `a fenced block is quoted`);

  // The fence state resets, so prose after a closed block gets its check.
  const afterFence = [FENCE, `let sleep = may;`, FENCE, `The board would sleep.`].join("\n");
  assert.deepEqual(words(afterFence), [`would`], `the fence state resets`);

  // A blanked span holds its width, so the line and the column stay true.
  // Count the second line by hand: the modal starts at column 20.
  const positioned = [`The first line is clean.`, `A ${TICK}may${TICK} span, then would here.`];
  const found = findModals(FIXTURE, positioned.join("\n"));
  assert.equal(found.length, 1, `the span in the fixture is silent`);
  assert.equal(found[0].line, 2, `the line number points at the right line`);
  assert.equal(found[0].column, 20, `the column points at the right word`);
  assert.equal(found[0].text, positioned[1], `the report prints the original line`);

  // MUTATION TEST: an empty file set must fail, not report a clean repository.
  assert.throws(() => scan([]), /empty/, `an empty file set fails`);

  // A scan of two files reports the path of each hit.
  const two = scan([
    { path: `a.md`, source: `The board should sleep.` },
    { path: `b.md`, source: `The board can sleep.` },
  ]);
  assert.deepEqual(
    two.map((hit) => hit.path),
    [`a.md`],
    `the scan names the file of the hit`,
  );

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function main(): void {
  const args = process.argv.slice(2);
  const mode = args.find((a) => a.startsWith("--")) ?? "--check";

  if (mode === "--self-test") {
    selfTest();
    return;
  }

  if (mode !== "--check" && mode !== "--list") {
    console.error(`unknown mode ${mode}`);
    console.error("use --check, --list, or --self-test");
    process.exitCode = 2;
    return;
  }

  const files = trackedTextFiles();
  const hits = scan(files);
  const failing = mode === "--check" && hits.length > 0;
  const write = (line: string): void => {
    if (failing) console.error(line);
    else console.log(line);
  };

  for (const hit of hits) {
    write(`${hit.path}:${hit.line}:${hit.column}: ${hit.word}`);
    write(`    ${hit.text}`);
  }

  if (hits.length === 0) {
    console.log(`${files.length} files scanned: no unapproved modal`);
    return;
  }

  write(`${files.length} files scanned: ${hits.length} unapproved modals`);
  if (failing) {
    console.error(`ASD-STE100 rule 3.4 approves can, will, and must. Rewrite the lines above.`);
    process.exitCode = 1;
  }
}

main();
