// CodePop v2 — Node ESM resolve hook for external-repo `'codepop'` imports and nested hot-reload cache busting.
// Uses Node 22.15+ `module.registerHooks` synchronously when available, falling back to Node 22.0–22.14 `module.register`.

import moduleApi from 'node:module';

export const SDK_INDEX_URL = new URL('./sdk/index.mjs', import.meta.url).href;

const REGISTERED_KEY = Symbol.for('codepop.v2.nodeLoaderRegistered');

function extractVersionNonce(parentURL) {
  if (!parentURL || typeof parentURL !== 'string') return null;
  try {
    const v = new URL(parentURL).searchParams.get('v');
    return v != null && v !== '' ? v : null;
  } catch {
    return null;
  }
}

function isRelativeSpecifier(specifier) {
  return (
    typeof specifier === 'string' &&
    (specifier.startsWith('./') || specifier.startsWith('../') || specifier === '.' || specifier === '..')
  );
}

function attachNonceIfJs(resolvedUrl, nonce) {
  let u;
  try {
    u = new URL(resolvedUrl);
  } catch {
    return resolvedUrl;
  }
  if (u.protocol !== 'file:') return resolvedUrl;
  if (!/\.m?js$/i.test(u.pathname)) return resolvedUrl;
  if (!u.searchParams.has('v')) u.searchParams.set('v', nonce);
  return u.href;
}

function resolveSync(specifier, context, nextResolve) {
  if (specifier === 'codepop' || specifier === 'codepop/sdk' || specifier === '@waitaoxiao985/codepop' || specifier === '@waitaoxiao985/codepop/sdk') {
    return { url: SDK_INDEX_URL, shortCircuit: true };
  }
  const res = nextResolve(specifier, context);
  const nonce = extractVersionNonce(context?.parentURL);
  if (nonce && isRelativeSpecifier(specifier) && res?.url) {
    const busted = attachNonceIfJs(res.url, nonce);
    if (busted !== res.url) return { ...res, url: busted };
  }
  return res;
}

/** Async resolve hook used by `module.register()` fallback on Node 22.0–22.14. */
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'codepop' || specifier === 'codepop/sdk' || specifier === '@waitaoxiao985/codepop' || specifier === '@waitaoxiao985/codepop/sdk') {
    return { url: SDK_INDEX_URL, shortCircuit: true };
  }
  const res = await nextResolve(specifier, context);
  const nonce = extractVersionNonce(context?.parentURL);
  if (nonce && isRelativeSpecifier(specifier) && res?.url) {
    const busted = attachNonceIfJs(res.url, nonce);
    if (busted !== res.url) return { ...res, url: busted };
  }
  return res;
}

/** Idempotently register the CodePop ESM resolve hook in the current Node process. */
export function ensureCodePopLoader() {
  if (globalThis[REGISTERED_KEY]) return globalThis[REGISTERED_KEY];
  if (typeof moduleApi.registerHooks === 'function') {
    moduleApi.registerHooks({ resolve: resolveSync });
    globalThis[REGISTERED_KEY] = 'registerHooks';
    return globalThis[REGISTERED_KEY];
  }
  if (typeof moduleApi.register === 'function') {
    moduleApi.register(import.meta.url);
    globalThis[REGISTERED_KEY] = 'register';
    return globalThis[REGISTERED_KEY];
  }
  return null;
}
