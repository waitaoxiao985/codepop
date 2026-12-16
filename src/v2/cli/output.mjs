// Unified CLI JSON envelope: with --json, stdout carries exactly one JSON
// document; human logs go to stderr. Commands stash their payload via
// setResult(); main() wraps it.
let state = null;

export class CliError extends Error {
  constructor(message, { code = 'CLI_ERROR', exitCode = 2, fix } = {}) {
    super(message);
    this.code = code;
    this.exitCode = exitCode;
    this.fix = fix;
  }
}

export function beginJson(command, version) {
  state = { command, version, startedAt: Date.now(), data: null, warnings: [], errors: [] };
  return state;
}

export function setResult(data, { warnings = [], errors = [] } = {}) {
  if (!state) return;
  if (data !== undefined) state.data = data;
  state.warnings.push(...warnings);
  state.errors.push(...errors);
}

export function addWarning(code, message) {
  if (state) state.warnings.push({ code, message });
}

export function envelope(ok) {
  if (!state) return null;
  return {
    schemaVersion: 1,
    command: state.command,
    ok,
    version: state.version,
    durationMs: Date.now() - state.startedAt,
    data: state.data,
    warnings: state.warnings,
    errors: state.errors,
  };
}
