# Retry contract

`normalizeRetryPolicy` accepts `maxAttempts`, `baseDelayMs`, `maxDelayMs`, and
`retryableCodes`. Integer limits are clamped to their documented ranges;
`maxDelayMs` must never be lower than the normalized base delay. Codes are
trimmed, empty entries are removed, and first-seen order is preserved.

`delayForAttempt` uses capped exponential backoff. Attempt one has zero delay;
attempt two starts at `baseDelayMs`; later attempts double until `maxDelayMs`.

`parseRetryAfter(value, nowMs)` accepts non-negative delta-seconds or an HTTP
date. It returns a non-negative delay in milliseconds, rounded down to an
integer, and returns `undefined` for invalid or negative values.

`planRetryBatch(items, policy, nowMs)` returns one immutable plan entry per input
item in original order. IDs must be unique non-empty strings. An item is
retryable only when its code is in the normalized allowlist and its next attempt
does not exceed `maxAttempts`. A valid item `retryAfter` overrides exponential
delay but remains capped by `maxDelayMs`. The function must not mutate the input
array, item objects, or policy object.

The public index exports all four functions.
