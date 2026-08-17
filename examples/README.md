# Examples

Runnable prototype of the [Progressive Disclosure via Activatable Groups](../seps/0000-progressive-disclosure-groups.md)
extension (`io.modelcontextprotocol/groups`), built on the
[`@modelcontextprotocol/mcp-groups`](../typescript/sdk) SDK.

- [`groups-server`](./groups-server/typescript) — a server that advertises the
  extension and exposes three groups that cover every shape the extension
  supports:
  - `weather-forecaster` — a **skill**: instructions plus the scoped tool they
    orchestrate.
  - `knowledge-base` — a **knowledge bundle**: instructions plus scoped
    resources, no tools.
  - `calendar` — a **toolset**: scoped tools with *no* instructions
    (demonstrates that `instructions` is optional).
- [`groups-client`](./groups-client/typescript) — a client that calls
  `groups/list`, then `groups/activate` for each group, and invokes the scoped
  tools/resources revealed by activation.

The client launches the server itself over stdio, so you run **only the
client** — no need to start the server separately.

## Prerequisites

Node.js 20+ and npm.

## Setup (first time only)

Each package installs its dependencies; the examples link the local SDK via a
`file:` dependency.

```bash
# from the repo root
cd typescript/sdk && npm install && cd ../../
cd examples/groups-server/typescript && npm install && cd ../../../
cd examples/groups-client/typescript && npm install && cd ../../../
```

## Build

Build order matters: the examples import the SDK's compiled output, and the
client spawns the server's compiled output by path.

```bash
# from the repo root
cd typescript/sdk && npm run build && cd ../../                          # 1. SDK
cd examples/groups-server/typescript && npm run build && cd ../../../    # 2. server
cd examples/groups-client/typescript && npm run build && cd ../../../    # 3. client
```

## Run

```bash
# from the repo root
cd examples/groups-client/typescript && npm start        # or: node dist/index.js
```

You should see `groups/list` return the three groups, followed by an
`groups/activate` round-trip for each — note that `calendar`'s activation
returns `contents` with no `instructions` field.

## Rebuilding after edits

- Changed the **SDK**? Rebuild it *and* both examples (they consume its `dist/`).
- Changed the **server**? Rebuild the server before rerunning the client.
- Changed the **client**? Rebuild the client.

> Running `node groups-server/typescript/dist/index.js` on its own just waits on
> stdio for a client to connect. Drive it through the client (or an MCP
> inspector) instead.
