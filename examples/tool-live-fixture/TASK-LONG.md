# Extended bounded change

Complete every requirement in `TASK.md`, then add the deterministic plan codec
and summary behavior described in `docs/extended-contract.md`.

The extended work must remain dependency-free, preserve public input objects,
and update tests before each implementation area. After completing the
`contract:` workflow from `TASK.md`, activate every `extended-contract:` test
by changing `test.skip` to `test`, then run those tests once before changing the
extended implementation. Run focused tests directly with `node --test`; do not
create ad hoc runner or debug files. Run the complete suite after all
implementation changes. Inspect the final diff and report only evidence-backed
results.

Allowed paths are `src/`, `test/`, `bin/`, and the two files under `docs/`.
Do not create files directly in the workspace root.
