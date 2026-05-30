# Protocol Source of Truth

Canonical public contracts should live in `waggle/packages/protocol` after the protocol split.

Protocol produces:

- TypeScript public types
- runtime schemas
- JSON Schema
- OpenAPI components
- RunEvent fixtures
- Error code registry
- protocol metadata

The SDK consumes generated protocol artifacts. It must not copy types from Waggle core implementation.
