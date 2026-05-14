# Memory Plane

BeeLoop memory is managed by the control plane, not by sandbox files.

| Layer | Lifecycle | Storage target | Rule |
| --- | --- | --- | --- |
| Run Scratch | single run | sandbox scratch | destroyed after run |
| Session Window | minutes-hours | Redis | scoped to session |
| Working Summary | session | PostgreSQL / Redis | audited summary |
| Long-term User | long-term | PostgreSQL + pgvector | proposal-only writes |
| Workspace | long-term | product backend | product-owned |
| Package Evolution | long-term | Package Registry | release/audit owned |

Allowed tools are `memory.recall`, `memory.propose_write`, and `memory.propose_forget`. Raw write/delete/export/cross-workspace read tools are denied.
