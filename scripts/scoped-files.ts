#!/usr/bin/env -S npx tsx
/**
 * List the tracked files that a tool reads, and run git with no `GIT_`
 * variable of the caller.
 *
 * `scripts/ste-check.ts` and `scripts/hash-check.ts` each read a fixed list of
 * tracked files. Each tool held its own copy of the code that asks git for the
 * list. A fix in one copy did not reach the other. This module holds the one
 * copy, and both tools import it.
 *
 * The module exports four things:
 *   - `hermeticEnv` gives the environment of the caller with no `GIT_`
 *     variable.
 *   - `git` runs one git command in a directory, in that environment.
 *   - `listScopedFiles` lists the tracked files that match a list of pathspecs.
 *   - `makeFixtureRepo` makes a fixture repository for a test.
 *
 * This module must never import `scripts/ste-check.ts` or
 * `scripts/hash-check.ts`. Each of them runs `main()` when it loads.
 *
 * Usage:
 *   scripts/scoped-files.ts --self-test  Run the tests for this module.
 *
 * Exit code 0 means that every test passed. Exit code 2 means that a test
 * failed or that the usage was wrong.
 */
import { lstatSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
import { runsAsEntryPoint } from "./firmware-test.ts";

/** The prefix of each variable that sends git to another repository. */
const GIT_PREFIX = "GIT_";

/** The environment of the caller, with each `GIT_` variable removed. */
export function hermeticEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith(GIT_PREFIX)));
}

/**
 * The result of one git command.
 *
 * The text in `out` and `err` is not trimmed. The `-z` output of `ls-files`
 * can start with a space that belongs to the first path. A caller that needs
 * trimmed text calls `.trim()`.
 */
export interface GitResult {
  readonly ok: boolean;
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/**
 * Run git in a directory with no `GIT_` variable of the caller.
 *
 * A hook exports `GIT_DIR` and `GIT_INDEX_FILE`, and either one sends git to
 * another repository.
 *
 * @param cwd The directory where git runs.
 * @param args The arguments for git.
 * @returns The exit code and the text of the command.
 * @throws If git does not start.
 */
export function git(cwd: string, args: readonly string[]): GitResult {
  const done = spawnSync("git", [...args], { cwd, env: hermeticEnv(), encoding: "utf8" });
  if (done.error) throw done.error;
  return { ok: done.status === 0, code: done.status ?? -1, out: done.stdout ?? "", err: done.stderr ?? "" };
}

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
    throw new Error(`git could not list the files of the pathspecs. ${listed.err.trim()}`);
  }
  return listed.out
    .split("\0")
    .filter((path) => path.length > 0)
    .filter((path) => !lstatSync(join(root, path)).isSymbolicLink());
}

/**
 * Make a fixture repository that git resolves as its own root.
 *
 * The path is unique for each process and each call, thus two runs at the same
 * time do not share a directory. The caller removes the directory.
 *
 * @param prefix The start of the name of the directory.
 * @param files The text of each file, by path relative to the root.
 * @param links Each symlink to a directory. The key is the path of the link,
 *   and the value is its target.
 * @returns The root of the fixture repository, with one commit.
 */
export function makeFixtureRepo(
  prefix: string,
  files: Readonly<Record<string, string>>,
  links: Readonly<Record<string, string>>,
): string {
  const root = join(tmpdir(), `${prefix}-${process.pid}-${process.hrtime.bigint()}`);
  mkdirSync(root, { recursive: true });
  const run = (args: readonly string[]): void => {
    const done = git(root, args);
    assert.equal(done.ok, true, `git ${args.join(" ")} failed: ${done.err}`);
  };
  run(["init", "--quiet"]);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  for (const [path, target] of Object.entries(links)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    symlinkSync(target, join(root, path), "dir");
  }
  run(["add", "--all"]);
  run(["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--quiet", "--message", "fixture"]);
  return root;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** Run the tests for this module. */
function selfTest(): void {
  const root = makeFixtureRepo(
    "scoped-files",
    {
      "notes/in-scope.md": `one`,
      "notes/also-in-scope.md": `two`,
      "notes/out-of-scope.md": `three`,
      "tests/hrm-one/a.txt": `a`,
      "tests/hrm-two/b.txt": `b`,
      "target/readme.md": `a directory that a symlink names`,
    },
    { "notes/latest": "../target" },
  );
  try {
    // The fixture is the repository that git resolved, never the real one.
    const top = git(root, ["rev-parse", "--show-toplevel"]).out.trim();
    assert.equal(realpathSync(top), realpathSync(root), `git resolved the fixture`);

    // Only the files in scope come back. A symlink to a directory is not prose.
    assert.deepEqual(
      listScopedFiles(root, ["notes/in-scope.md", "notes/also-in-scope.md", "notes/latest", "tests/hrm-*"]),
      ["notes/also-in-scope.md", "notes/in-scope.md", "tests/hrm-one/a.txt", "tests/hrm-two/b.txt"],
      `only the files in scope come back`,
    );
    assert.ok(lstatSync(join(root, "notes/latest")).isSymbolicLink(), `the fixture holds a symlink`);

    // MUTATION TEST: a pathspec that matches nothing stops the run and names itself.
    assert.throws(
      () => listScopedFiles(root, ["notes/in-scope.md", "notes/missing.md"]),
      /notes\/missing\.md/,
      `an unmatched pathspec throws with its name`,
    );
    assert.throws(() => listScopedFiles(root, ["tests/nothing-*"]), /tests\/nothing-\*/, `an unmatched glob throws`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  console.log("self-test: all assertions passed");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/** Run the mode that the command line names. */
function main(): void {
  const mode = process.argv.slice(2).find((arg) => arg.startsWith("--"));
  if (mode === "--self-test") {
    selfTest();
    return;
  }
  console.error(`unknown mode ${mode ?? "(none)"}`);
  console.error("use --self-test");
  process.exitCode = 2;
}

if (runsAsEntryPoint(import.meta.url, process.argv[1])) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
