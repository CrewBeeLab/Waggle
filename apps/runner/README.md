# BeeLoop Runner

The runner is the per-run process intended to execute inside the sandbox Job/Pod. It is separated as an app because it has a different deployment artifact and security boundary than the Control Plane API.

Current implementation is a bootstrap contract only; it does not yet call PI SDK or execute model sessions.
