/**
 * tokens.js — Shared timing tokens
 *
 * Semantic duration tokens for pipeline animation and construct definitions.
 * Shared between pipeline-viz and runway.
 */

export const TIMING_TOKENS = {
  flash:   400,   // trigger, notify, get resource
  quick:   800,   // simple task, status post, semver bump
  steady: 1400,   // build, publish, changelog
  slow:   2200,   // test suite, compile+test
  crawl:  3000,   // security scan, heavy analysis
}

/**
 * Resolve a timing value to milliseconds.
 * Accepts a token string ('slow'), a raw number (2200), or returns fallback.
 */
export function resolveMs(timing, fallback = 1000) {
  if (typeof timing === 'number') return timing
  return TIMING_TOKENS[timing] || fallback
}
