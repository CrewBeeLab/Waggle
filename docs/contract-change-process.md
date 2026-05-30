# Contract Change Process

Use this process for any public contract change:

1. Update `waggle/packages/protocol`.
2. Update JSON Schema.
3. Update OpenAPI components.
4. Update protocol fixtures.
5. Update Waggle server validation/routes/services.
6. Run Waggle contract tests.
7. Generate SDK types/client/schemas.
8. Update SDK validators/examples/docs.
9. Run SDK contract tests.
10. Update `compatibility-matrix.md`.
11. Add migration notes for breaking changes.
