# Coding Agent Rules

Task types:

- `protocol-change`: may change protocol + SDK generated artifacts + contract tests.
- `waggle-implementation`: only changes Waggle implementation, not SDK public API.
- `sdk-helper`: only changes SDK helper/client/docs, not protocol.
- `docs-only`: documentation/examples only.
- `refactor`: must include dependency-rule verification.

Do not introduce `@waggle-ai/sdk` imports into `waggle/packages/core`. Do not import Waggle core from SDK.
