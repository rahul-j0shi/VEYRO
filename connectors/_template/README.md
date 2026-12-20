# Connector template

Copy this folder to `connectors/<id>/`, then fill in `descriptor.mjs`, the playbook in
`flows/`, and this README (what the connector does, its sign-in, its limits, its quirks).
Delete `adapter.mjs` if every flow is a playbook. `npm test` checks that the descriptor is
valid and every playbook it names exists. Full guide: [docs/connectors.md](../../docs/connectors.md).
