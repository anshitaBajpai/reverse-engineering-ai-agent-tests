// Finds what changed in the app since the last run and has Claude write tests for it.
//
//   npm run changes            show what changed (doesn't use Claude)
//   npm run auto               write tests for the changes, then run all tests
//   npm run auto -- "note"     the same, and tell Claude what you meant to change
//   npm run accept             mark the app's current code as tested
//
// The app is only ever read. Claude works on a copy of its code, can't run commands,
// and can only write to e2e/auto/.

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { frontendDir, projectDir } from "./app-dir.js";

const appSrc = path.join(frontendDir, "src");
const copyDir = path.join(projectDir, "app-copy");
const lastTested = path.join(copyDir, "last-tested"); // the app's code as of the last good run
const now = path.join(copyDir, "now"); // the app's code today (temporary)
const diffFile = path.join(copyDir, "changes.diff"); // the difference (temporary)
const autoTests = path.join(projectDir, "e2e", "auto");
const MAX_FIXES = 2;

const isSource = (file) => /\.(jsx?|tsx?|css|html)$/.test(file) && !/\.test\.[jt]sx?$/.test(file);

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .sort();
}

function copySource(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  for (const file of listFiles(from).filter(isSource)) {
    fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true });
    fs.copyFileSync(path.join(from, file), path.join(to, file));
  }
}

function removeTemporaryFiles() {
  fs.rmSync(now, { recursive: true, force: true });
  fs.rmSync(diffFile, { force: true });
}

function gitDiff(...options) {
  const result = spawnSync(
    "git",
    ["diff", "--no-index", "--no-color", "--ignore-space-at-eol", ...options, "last-tested", "now"],
    { cwd: copyDir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  // Exit code 0 means no differences and 1 means differences; anything else is an error.
  if (result.error || result.status > 1) {
    throw new Error(`Could not compare the code: ${result.error?.message || result.stderr}`);
  }
  return result.stdout.trim();
}

/** File name → fingerprint of every AI-written test, to see which ones Claude touched. */
function fingerprintTests() {
  return Object.fromEntries(
    listFiles(autoTests).map((file) => [
      file,
      crypto.createHash("sha1").update(fs.readFileSync(path.join(autoTests, file))).digest("hex"),
    ]),
  );
}

function runTests() {
  const cli = path.join(projectDir, "node_modules", "@playwright", "test", "cli.js");
  const result = spawnSync(process.execPath, [cli, "test", "--reporter=list"], {
    cwd: projectDir,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: "0" },
  });
  return { passed: result.status === 0, output: `${result.stdout || ""}${result.stderr || ""}` };
}

function askClaude(prompt, sessionId) {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY; // always use the Claude plan, never a paid key

  const result = spawnSync(
    path.join(projectDir, "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"),
    [
      "--print",
      "--output-format", "json",
      "--model", process.env.CLAUDE_MODEL || "sonnet",
      "--restricted", // no commands, and no files outside this project
      "--strict-mcp-config", // no connectors
      "--tools", "Read,Glob,Grep,Edit,Write",
      "--permission-mode", "dontAsk", // refuse anything not allowed on the next line
      "--allowedTools", "Edit(e2e/auto/**)",
      ...(sessionId ? ["--resume", sessionId] : []),
    ],
    { cwd: projectDir, input: prompt, encoding: "utf8", env, maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60_000 },
  );
  if (result.error) throw new Error(`Claude did not run: ${result.error.message}`);

  let reply;
  try {
    reply = JSON.parse(result.stdout);
  } catch {
    throw new Error(`Claude failed: ${result.stderr || result.stdout}`);
  }
  if (reply.is_error) throw new Error(`Claude failed: ${reply.result || reply.subtype}`);
  return reply;
}

function firstPrompt(note) {
  return [
    fs.readFileSync(path.join(projectDir, "write-tests.md"), "utf8"),
    "## Files that changed\n",
    gitDiff("--stat"),
    "\n## The developer's note about this change\n",
    note || "(none)",
  ].join("\n");
}

function fixPrompt(output) {
  return `I ran all the tests and some failed:

${output.slice(-8000)}

For each failure:
- Your new test has a mistake: fix the test.
- The app behaves wrongly, or the change broke an older test: leave it failing and explain it under "Needs your decision".

Then write the full report again.`;
}

function main() {
  const args = process.argv.slice(2);
  const note = args.filter((arg) => !arg.startsWith("--")).join(" ").trim();

  if (args.includes("--accept")) {
    copySource(appSrc, lastTested);
    console.log("Done. The app's current code is marked as tested.");
    return 0;
  }

  if (!listFiles(lastTested).length) {
    copySource(appSrc, lastTested);
    console.log("First run: saved a copy of the app's code. Change something, then run this again.");
    return 0;
  }

  copySource(appSrc, now);
  const diff = gitDiff();
  if (!diff) {
    console.log("No changes found. Nothing to do.");
    return 0;
  }
  console.log(`Changes found:\n${gitDiff("--stat")}\n`);
  if (args.includes("--check")) return 0;

  fs.writeFileSync(diffFile, diff);
  fs.mkdirSync(autoTests, { recursive: true });
  const before = fingerprintTests();

  console.log("Claude is writing tests. This can take a few minutes...");
  let reply = askClaude(firstPrompt(note));
  console.log("Running all tests...");
  let tests = runTests();

  for (let fix = 1; !tests.passed && fix <= MAX_FIXES; fix += 1) {
    console.log("Some tests failed. Claude is checking why...");
    const previous = JSON.stringify(fingerprintTests());
    reply = askClaude(fixPrompt(tests.output), reply.session_id);
    if (JSON.stringify(fingerprintTests()) === previous) break; // nothing left for Claude to fix
    console.log("Running all tests again...");
    tests = runTests();
  }

  const touched = Object.entries(fingerprintTests()).filter(([file, hash]) => before[file] !== hash);
  console.log(`\n----- Report -----\n\n${reply.result}\n\n----- Test run -----\n`);
  console.log(tests.output.trim());
  console.log("\n----- Result -----\n");
  for (const [file] of touched) {
    console.log(`${before[file] ? "Updated" : "New"}: e2e/auto/${file.replaceAll("\\", "/")}`);
  }
  if (!tests.passed) {
    console.log("Some tests FAILED. Read the report above, fix the app or the test, and run this again.");
    return 1;
  }
  fs.rmSync(lastTested, { recursive: true, force: true });
  fs.cpSync(now, lastTested, { recursive: true });
  console.log("All tests passed. Please review any new tests before you keep them.");
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  removeTemporaryFiles();
}
