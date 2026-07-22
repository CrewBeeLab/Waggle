# Bounded change

Implement the retry-delay and batch-planning behavior described in
`docs/retry-contract.md`.

Work in this order:

1. Explore the project with tree and glob, search for the relevant symbols and
   behavior, then read the implementation, public exports, and tests.
2. Before changing source, activate every test whose name starts with
   `contract:` by changing `test.skip` to `test`. Run the focused suite and
   retain the failing result as evidence that the contract tests catch the
   missing behavior. Do not leave any `contract:` test skipped.
3. Implement the smallest coherent change across the relevant source modules.
4. Run the focused suite, then the complete suite.
5. Inspect the final diff with the governed diff tool and summarize changed
   files, the intentional failing test evidence, and final passing evidence.

Do not install dependencies or change files outside `src/`, `test/`, and
`docs/retry-contract.md`.
