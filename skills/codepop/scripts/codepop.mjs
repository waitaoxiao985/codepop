#!/usr/bin/env node
// CodePop CLI wrapper for skill-only installs: bootstraps the engine
// (CODEPOP_HOME → in-repo → PATH → cached clone) then forwards every
// argument to the real CLI. Agents should call this instead of assuming
// `codepop` is on PATH:
//   node scripts/codepop.mjs check film.mjs --det
//   node scripts/codepop.mjs render film.mjs --out output/film.mp4 --audit

import { locateEngine, runEngine } from './bootstrap.mjs';

try {
  const engine = await locateEngine({ log: (msg) => console.error(msg) });
  process.exitCode = await runEngine(engine, process.argv.slice(2));
} catch (err) {
  console.error(`Error: ${err.message || err}`);
  process.exitCode = 1;
}
