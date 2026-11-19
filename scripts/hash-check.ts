#!/usr/bin/env -S npx tsx
/**
 * Keep every commit hash that the prose cites reachable from HEAD.
 *
 * `notes/corne.md` and `notes/home-row-mods.md` cite a commit when the history
 * holds something the file cannot repeat. One row tells me to follow a commit
 * to get four deleted behaviors back. That row is a recovery instruction, and a
 * recovery instruction that names nothing is worse than no instruction at all.
 *
 * A squash merge gives the merged work a new hash. A citation that a branch
 * wrote then points at a commit that the default branch never holds. That
 * happened twice in one day here, and neither time made a sound.
 *
 * Git answers the question, not a pattern. The script finds each candidate with
 * a pattern, because a hash in prose is a lexical thing. It then asks git
 * whether the object exists, whether the object is a commit, and whether HEAD
 * reaches it. Every verdict is a fact about this repository.
 *
 * The script reads a fixed list of tracked Markdown files: the notes of the
 * Corne config. A citation that matters lives in prose, and this keeps the
 * fixtures below out of the scan. A pathspec that matches no tracked file stops
 * the run with exit code 2.
 *
 * Usage:
 *   scripts/hash-check.ts --check      Exit 1 if a citation reaches nothing.
 *   scripts/hash-check.ts --list       Print every citation and its verdict.
 *   scripts/hash-check.ts --self-test  Run the tests for this script.
 *
 * The exit code is the answer, and each code means one thing:
 *   0  Every citation is reachable.
 *   1  A citation reaches nothing. The lines stand on stderr.
 *   2  The script could not answer. Bad usage, a shallow checkout, or a file
 *      it cannot read.
 *
 * A caller must be able to tell 1 from 2. A rotten citation is prose to fix,
 * and a script that could not answer is a script to fix.
 */
import { lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

/**
 * A hash inside a backtick span.
 *
 * Git takes 4 characters, but this repository writes 7. A bare hash in running
 * text stays out, because the prose here writes every technical noun in a span,
 * and a bare hex word is more often a value than a citation.
 */
const HASH_SPAN = /`([0-9a-f]{7,40})`/g;

/** One commit hash that the prose cites, at the place a reader finds it. */
export interface Citation {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly hash: string;
  readonly text: string;
}

/** What git says about one cited hash. */
export type Verdict = "reachable" | "unreachable" | "ambiguous" | "not a commit" | "unknown";

/** Every verdict except the good one. */
export type BadVerdict = Exclude<Verdict, "reachable">;

/** A citation that HEAD does not reach, with the reason. */
export interface Problem {
  readonly citation: Citation;
  readonly verdict: BadVerdict;
}

/** One file to test, already read and decoded. */
export interface TextFile {
  readonly path: string;
  readonly source: string;
}

/**
 * Ask git about one hash.
 *
 * The tests give a function that asks nothing, so every test runs without a
 * repository and keeps its verdict after the history moves.
 */
export type Resolver = (hash: string) => Verdict;

/** What to do about each kind of bad citation. */
export const ADVICE: Record<BadVerdict, string> = {
  unreachable: "the commit exists, but HEAD does not reach it. A squash or a rebase replaced it.",
  ambiguous: "more than one object starts with this prefix. Write more characters.",
  "not a commit": "this object exists, but it is not a commit.",
  unknown: "no object in this repository starts with this prefix.",
};

/**
 * Find every cited hash in one file.
 *
 * @param path The path to report, relative to the root of the repository.
 * @param source The whole text of the file.
 * @returns One citation for each hash, in file order.
 */
export function findCitations(path: string, source: string): Citation[] {
  const found: Citation[] = [];
  source.split("\n").forEach((line, index) => {
    for (const match of line.matchAll(HASH_SPAN)) {
      found.push({
        path,
        line: index + 1,
        // The match starts at the backtick. One step gives a 1-based column,
        // and a second step moves past the backtick onto the hash itself.
        column: (match.index ?? 0) + 2,
        hash: match[1],
        text: line,
      });
    }
  });
  return found;
}

/**
 * Ask the resolver about each citation, and keep the bad answers.
 *
 * @param citations The citations to test.
 * @param resolve The function that answers for one hash.
 * @returns One problem for each citation that HEAD does not reach.
 */
export function judge(citations: readonly Citation[], resolve: Resolver): Problem[] {
  const problems: Problem[] = [];
  for (const citation of citations) {
    const verdict = resolve(citation.hash);
    if (verdict === "reachable") continue;
    problems.push({ citation, verdict });
  }
  return problems;
}

/**
 * Find every cited hash in a set of files.
 *
 * @param files The files to test.
 * @returns One citation for each hash, in file order.
 * @throws If the file set is empty. A report about no files tells a reader
 *   nothing, and it looks exactly like a clean repository.
 */
export function scan(files: readonly TextFile[]): Citation[] {
  if (files.length === 0) {
    throw new Error("the file set is empty, so a clean report proves nothing");
  }
  return files.flatMap((file) => findCitations(file.path, file.source));
}

// ---------------------------------------------------------------------------
// Git
// ---------------------------------------------------------------------------

/** The result of one git command. */
interface GitResult {
  readonly ok: boolean;
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** The prefix of each variable that sends git to another repository. */
const GIT_PREFIX = "GIT_";

/** The environment of the caller, with each `GIT_` variable removed. */
function hermeticEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith(GIT_PREFIX)));
}

/**
 * Run one git command in the repository, and keep its exit code.
 *
 * Git runs with no `GIT_` variable of the caller. A hook exports `GIT_DIR` and
 * `GIT_INDEX_FILE`, and either one sends git to another repository.
 */
function git(root: string, args: readonly string[]): GitResult {
  const done = spawnSync("git", [...args], { cwd: root, env: hermeticEnv(), encoding: "utf8" });
  if (done.error) throw done.error;
  return { ok: done.status === 0, code: done.status ?? -1, out: (done.stdout ?? "").trim(), err: (done.stderr ?? "").trim() };
}

/**
 * Stop the run if the checkout holds a part of the history.
 *
 * A shallow checkout answers every ancestry question with "no", so the script
 * reports each true citation as rotten. GitHub Actions clones one commit by
 * default, so the workflow sets `fetch-depth: 0`.
 *
 * @param root The root of the repository.
 * @throws If the checkout is shallow, or if git cannot answer.
 */
function refuseShallow(root: string): void {
  const shallow = git(root, ["rev-parse", "--is-shallow-repository"]);
  if (!shallow.ok) throw new Error("git could not tell whether the checkout is shallow");
  if (shallow.out === "true") {
    throw new Error(
      "the checkout is shallow, so every ancestry answer is wrong. " +
        "Set fetch-depth: 0 on actions/checkout.",
    );
  }
}

/**
 * Build a resolver that asks git about one hash.
 *
 * @param root The root of the repository.
 * @returns A function that gives the verdict for one hash.
 */
export function gitResolver(root: string): Resolver {
  return (hash: string): Verdict => {
    const matches = git(root, ["rev-parse", `--disambiguate=${hash}`]);
    if (!matches.ok) throw new Error(`git could not read the object database for ${hash}`);
    const names = matches.out.split("\n").filter((name) => name.length > 0);
    if (names.length === 0) return "unknown";
    if (names.length > 1) return "ambiguous";

    const full = names[0];
    const type = git(root, ["cat-file", "-t", full]);
    if (!type.ok) throw new Error(`git could not name the type of ${full}`);
    if (type.out !== "commit") return "not a commit";

    const ancestor = git(root, ["merge-base", "--is-ancestor", full, "HEAD"]);
    if (ancestor.code === 0) return "reachable";
    if (ancestor.code === 1) return "unreachable";
    throw new Error(`git could not test the ancestry of ${full}`);
  };
}

// ---------------------------------------------------------------------------
// The files to test
// ---------------------------------------------------------------------------

/**
 * The notes of the Corne config, at their paths in this repository.
 *
 * Issue 38 moved the Corne repository into this one. The decision of that issue
 * keeps each tool on the files that it read before the move, and a wider scope
 * is a separate decision. The other Markdown files cite commits of other
 * repositories, such as the ZMK fork and vial-qmk, and this repository does not
 * hold those commits. A pathspec here that matches no tracked file stops the
 * run.
 */
export const NOTES_PATHSPECS: readonly string[] = ["notes/corne.md", "notes/home-row-mods.md"];

/**
 * List the tracked files that match a list of pathspecs.
 *
 * Git makes the list. A symlink is not prose, so the list leaves it out.
 *
 * @param root The root of the repository.
 * @param pathspecs The pathspecs to list.
 * @returns The paths, relative to the root, in the order that git lists them.
 * @throws If a pathspec matches no tracked file. A list that matches nothing
 *   looks exactly like a clean report, so the run stops and names the pathspec.
 */
export function listScopedFiles(root: string, pathspecs: readonly string[]): string[] {
  const listed = git(root, ["ls-files", "-z", "--error-unmatch", "--", ...pathspecs]);
  if (!listed.ok) {
    throw new Error(`git could not list the files of the pathspecs. ${listed.err}`);
  }
  return listed.out
    .split("\0")
    .filter((path) => path.length > 0)
    .filter((path) => !lstatSync(join(root, path)).isSymbolicLink());
}

/**
 * Read every tracked note of the Corne config, from the root of the repository.
 *
 * A read fault throws, and the throw stops the run with exit code 2.
 *
 * @param root The root of the repository.
 * @returns The files to test, in the order that git lists them.
 */
function trackedMarkdown(root: string): TextFile[] {
  return listScopedFiles(root, NOTES_PATHSPECS).map((path) => ({
    path,
    source: readFileSync(join(root, path), "utf8"),
  }));
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/**
 * One backtick. Every fixture builds its spans from this constant, so a reader
 * of the source sees the span that the pattern looks for.
 */
const TICK = "`";

const FIXTURE = "fixture.md";

/** Every bad verdict, for the tests that walk all of them. */
const BAD_VERDICTS: readonly BadVerdict[] = ["unreachable", "ambiguous", "not a commit", "unknown"];

/** The hash of each citation in one fixture, in file order. */
function hashes(source: string): string[] {
  return findCitations(FIXTURE, source).map((citation) => citation.hash);
}

/** Wrap one token in a backtick span. */
function span(token: string): string {
  return `${TICK}${token}${TICK}`;
}

function selfTest(): void {
  // Every fixture is a string in memory. The tests therefore keep their verdict
  // after the history of this repository moves.

  // A short hash and a full hash both fire.
  assert.deepEqual(hashes(`Commit ${span("05b389d")} restores them.`), ["05b389d"], "7 characters fire");
  const full = "a".repeat(40);
  assert.deepEqual(hashes(`Commit ${span(full)} restores them.`), [full], "40 characters fire");

  // Two citations on one line both fire, in order.
  assert.deepEqual(
    hashes(`${span("05b389d")} and then ${span("78e6b4d")}.`),
    ["05b389d", "78e6b4d"],
    "two on one line fire in order",
  );

  // A token that is not a citation stays silent.
  assert.deepEqual(hashes(`Commit 05b389d has no span.`), [], "a bare hash is silent");
  assert.deepEqual(hashes(`Commit ${span("05b38d")} is short.`), [], "6 characters are silent");
  assert.deepEqual(hashes(`Commit ${span("a".repeat(41))} is long.`), [], "41 characters are silent");
  assert.deepEqual(hashes(`Read ${span("05B389D")}.`), [], "upper case is silent");
  assert.deepEqual(hashes(`Read ${span("nice_view")}.`), [], "a word is silent");
  assert.deepEqual(hashes(`Read ${span("2026-08-14")}.`), [], "a date is silent");

  // The line and the column point at the hash, not at the backtick.
  // Count the second line by hand: the hash starts at column 6.
  const positioned = [`The first line is clean.`, `See ${span("05b389d")} here.`];
  const found = findCitations(FIXTURE, positioned.join("\n"));
  assert.equal(found.length, 1, "the fixture holds one citation");
  assert.equal(found[0].line, 2, "the line number points at the right line");
  assert.equal(found[0].column, 6, "the column steps over the backtick");
  assert.equal(found[0].text, positioned[1], "the report prints the original line");

  // A reachable citation is silent.
  const one = findCitations(FIXTURE, `See ${span("05b389d")}.`);
  assert.equal(one.length, 1, "the fixture holds one citation");
  assert.equal(judge(one, () => "reachable").length, 0, "a reachable hash is silent");

  // MUTATION TEST: each bad verdict fires, and each keeps its own name. A guard
  // that cannot fail is worth nothing, and one that fails with the wrong reason
  // sends the reader to the wrong fix.
  for (const verdict of BAD_VERDICTS) {
    const problems = judge(one, () => verdict);
    assert.equal(problems.length, 1, `${verdict} fires`);
    assert.equal(problems[0].verdict, verdict, `${verdict} keeps its name`);
    assert.equal(problems[0].citation.hash, "05b389d", `${verdict} names the hash`);
    assert.ok(ADVICE[verdict].length > 0, `${verdict} carries advice`);
  }

  // One bad citation among good ones fires alone.
  const mixed = findCitations(FIXTURE, `${span("05b389d")} and ${span("78e6b4d")}.`);
  const oneBad = judge(mixed, (hash) => (hash === "78e6b4d" ? "unreachable" : "reachable"));
  assert.equal(oneBad.length, 1, "only the bad citation fires");
  assert.equal(oneBad[0].citation.hash, "78e6b4d", "the bad citation is the one named");

  // MUTATION TEST: an empty file set fails, and never reports a clean repository.
  assert.throws(() => scan([]), /empty/, "an empty file set fails");

  // The scan names the file of each citation.
  const two = scan([
    { path: `a.md`, source: `See ${span("05b389d")}.` },
    { path: `b.md`, source: `This file cites nothing.` },
  ]);
  assert.deepEqual(
    two.map((citation) => citation.path),
    [`a.md`],
    "the scan names the file of the citation",
  );

  listingTest();

  console.log("self-test: all assertions passed");
}

/** Make a fixture repository that git resolves as its own root. */
function makeFixture(): string {
  const root = join(tmpdir(), `hash-check-${process.pid}-${process.hrtime.bigint()}`);
  mkdirSync(root, { recursive: true });
  const run = (args: readonly string[]): void => {
    const done = git(root, args);
    assert.equal(done.ok, true, `git ${args.join(" ")} failed: ${done.err}`);
  };
  run(["init", "--quiet"]);
  const files: Readonly<Record<string, string>> = {
    "notes/in-scope.md": `See ${span("deadbee")}.`,
    "notes/also-in-scope.md": `Nothing here.`,
    "notes/out-of-scope.md": `See ${span("badc0de")}.`,
    "README.md": `See ${span("badc0de")}.`,
    "target/readme.md": `a directory that a symlink names`,
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  symlinkSync("../target", join(root, "notes/latest"), "dir");
  run(["add", "--all"]);
  run(["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--quiet", "--message", "fixture"]);
  return root;
}

/** The tests of the file list, run in a fixture repository. */
function listingTest(): void {
  const root = makeFixture();
  try {
    // The fixture is the repository that git resolved, never the real one.
    const top = git(root, ["rev-parse", "--show-toplevel"]).out;
    assert.equal(realpathSync(top), realpathSync(root), "git resolved the fixture");

    // Only the files in scope come back. A symlink to a directory is not prose.
    const pathspecs = ["notes/in-scope.md", "notes/also-in-scope.md", "notes/latest"];
    assert.deepEqual(
      listScopedFiles(root, pathspecs),
      ["notes/also-in-scope.md", "notes/in-scope.md"],
      "only the files in scope come back",
    );
    assert.ok(lstatSync(join(root, "notes/latest")).isSymbolicLink(), "the fixture holds a symlink");

    // A bad hash out of scope never reaches the scan.
    const listed = listScopedFiles(root, pathspecs).map((path) => ({
      path,
      source: readFileSync(join(root, path), "utf8"),
    }));
    assert.deepEqual(
      scan(listed).map((citation) => citation.path),
      ["notes/in-scope.md"],
      "a citation out of scope is not read",
    );

    // MUTATION TEST: a pathspec that matches nothing stops the run and names itself.
    assert.throws(
      () => listScopedFiles(root, ["notes/in-scope.md", "notes/missing.md"]),
      /notes\/missing\.md/,
      "an unmatched pathspec throws with its name",
    );

    // The constant of this tool matches the real files of this repository.
    const real = git(process.cwd(), ["rev-parse", "--show-toplevel"]).out;
    assert.deepEqual(
      listScopedFiles(real, NOTES_PATHSPECS),
      [...NOTES_PATHSPECS],
      "the real list matches the real files",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function main(): void {
  const args = process.argv.slice(2);
  const mode = args.find((arg) => arg.startsWith("--")) ?? "--check";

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

  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).out;
  refuseShallow(root);
  const files = trackedMarkdown(root);
  const citations = scan(files);
  const resolve = gitResolver(root);

  if (mode === "--list") {
    for (const citation of citations) {
      console.log(
        `${citation.path}:${citation.line}:${citation.column}: ${citation.hash} ${resolve(citation.hash)}`,
      );
    }
    console.log(`${files.length} files scanned: ${citations.length} citations`);
    return;
  }

  const problems = judge(citations, resolve);
  if (problems.length === 0) {
    console.log(
      `${files.length} files scanned: ${citations.length} citations, HEAD reaches every one`,
    );
    return;
  }

  for (const problem of problems) {
    const { citation, verdict } = problem;
    console.error(`${citation.path}:${citation.line}:${citation.column}: ${citation.hash}: ${verdict}`);
    console.error(`    ${citation.text}`);
    console.error(`    ${ADVICE[verdict]}`);
  }
  console.error(`${citations.length} citations: ${problems.length} reach nothing`);
  process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  if (process.env.HASH_CHECK_STACK === "1" && error instanceof Error) {
    console.error(error.stack);
  }
  process.exitCode = 2;
}
