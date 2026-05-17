# Agent Package Contract

An Agent Package is an external behavior bundle containing profile, prompt, tools, policy, confirmation rules, memory scope, output contract, card schema, evals, and examples. BeeLoop loads and governs packages but does not make product-specific packages core workspace packages.

The local fixture is `examples/sample-agent-package/agent.package.json`. It demonstrates generic single-entry package structure with `sample.*` product tools and `beeloop.*` built-ins, while Product Integration/Product Boundary controls which product namespaces may be called.
