# PI Adapter

`packages/runtime-pi` is the only workspace package allowed to import PI dependencies. `packages/protocol` and `packages/core` stay PI-free.

Production uses the PI core adapter seam; development/prototype paths may use the PI coding SDK adapter seam. PI built-ins and extension discovery are disabled, and all Waggle tools are routed through `RuntimeToolExecutor`.
