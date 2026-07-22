# Extended contract

`encodeRetryPlan(plan)` returns stable JSON with object keys in the documented
`id`, `attempt`, `retryable`, `delayMs`, `code` order. `decodeRetryPlan(text)`
accepts only that bounded public shape, rejects duplicate IDs and unknown keys,
and returns new immutable entries.

`summarizeRetryPlan(plan)` returns total, retryable, exhausted, and maximum
delay counters without mutating entries. Empty plans are valid.

`bin/plan-retries.mjs` reads one JSON request from stdin, writes only the encoded
plan to stdout, writes safe validation errors to stderr, and exits non-zero for
invalid input. It may import only public exports from `src/index.mjs`.
