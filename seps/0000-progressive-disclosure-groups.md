# SEP-XXXX: Progressive Disclosure via Activatable Groups

- **Status**: Draft
- **Type**: Extensions Track
- **Extension Identifier**: `io.modelcontextprotocol/groups`
- **Created**: 2026-08-17
- **Author(s)**: Kurtis Van Gent (@kurtisvg), Haoyu Wang (@helloeve)
- **Sponsor**: TBD
- **PR**: TBD

## Abstract

Agents slow down, spend more, and get less accurate as their tool list grows.
Servers that expose rich capabilities are forced to choose between flooding
every session with primitives it rarely needs and hiding capabilities the agent
can no longer discover. The ecosystem's answer to this — [Agent
Skills](https://agentskills.io) — has proven the underlying pattern:
**progressive disclosure**, where related capabilities are grouped into a
self-contained unit whose details load only when relevant.

This SEP defines that pattern as an **optional MCP extension**,
`io.modelcontextprotocol/groups`, rather than a change to the core protocol. The
extension introduces a `Group`: a named, lightweight bundle a server offers when
both sides have negotiated the extension. Two extension methods, `groups/list`
and `groups/activate`, preserve the progressive-discovery model in an MCP-native
way. Listing is cheap; a group's scoped tools, prompts, resources, and nested
groups stay hidden from `tools/list`, `prompts/list`, and `resources/list` until
activation, so a server can ship rich per-workflow capabilities without bloating
every session. Activation returns optional instructions plus the scoped
primitive definitions in one round-trip; clients choose how to surface them,
consistent with MCP's principle of not over-prescribing host behavior. Scoped
actions run through ordinary `tools/call` invocations against server-owned tools,
so the client needs no filesystem and no shell.

The extension is opt-in and disabled by default. Groups are also not
skill-specific: an Agent Skill is one *profile* of a group, but the same mechanism
serves instructions-only knowledge bundles and primitives-only toolsets equally. This positions the work as a general answer to tool and context
bloat, with skills as the motivating, widely adopted use case rather than the
definition.

This proposal offers an alternative to the resources-based [SEP-2640] — the
ongoing Skills over MCP proposal — and the closed [SEP-2076].

[sep-2084]:
    https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2084
[SEP-2640]:
    https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2640
[SEP-2076]:
    https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2076

## Motivation

### Tool and context bloat

Agents slow down, spend more, and get less accurate as their tool list grows.
Accuracy degrades past a handful of active tools; unused tool schemas are billed
on every turn; and per-token latency compounds across multi-step workflows. A
server with many specialized capabilities has no good option today: publishing
them all in `tools/list` bloats every session, while withholding them makes them
undiscoverable. What the ecosystem needs is a way for a server to express that a
capability is *situational* — available for a specific workflow, revealed only
when the agent commits to that workflow.

The same gap exists for *textual context*, not just tools. MCP has no mechanism
to progressively disclose instructions: `server.instructions` is a single blob
loaded once at initialization and always resident thereafter, and there is no way
for a server to hold a body of workflow instructions in reserve and surface it
only when the agent takes on the workflow it applies to. As a result, rich
instructional context faces the same forced choice as tools — bloat every session
or stay undiscoverable — with no in-between.

### Progressive disclosure is the proven pattern, not "skills"

Agent Skills exist in large part to address exactly this, grouping related
capabilities into a unit the agent pulls in only when relevant. But the value is
in the *pattern* — progressive disclosure over grouped primitives — not in the
"skill" framing. The same mechanism that lets a server defer a skill's supporting
tools until the skill is activated also lets a server:

- expose a **toolset** (e.g. all 20 calendar operations) that stays collapsed to
  a single entry until the agent needs calendaring;
- ship a **knowledge bundle** of instructions and reference resources with no
  executable tools at all;
- combine both — instructions *and* the tools they orchestrate — which is what
  an Agent Skill is.

Baking this into a `Skill`-named surface would create an artificial hierarchy
between skills and other MCP primitives. The progressive disclosure pattern
applies equally to organizational knowledge and in-context learning, not just
tool-usage workflows. A general `Group` keeps the mechanism uniform and lets
"skill" be a *profile* of a group, not a privileged type.

### This belongs in typed protocol responses, not markdown

Resources are files. A `SKILL.md` served through `resources/` can mention tool
names, list required prompts, and point at companion resources. In that sense a
resource *can* reference other primitives. But pushing those references into file
content moves protocol structure down into the data plane. The client is no
longer reading a structured protocol response; it is parsing markdown to figure
out which tools a group gates, when to reveal them, and how to tie instructions
back to capabilities.

This extension keeps the semantics typed. A group's tools, prompts, resources,
and nested groups are typed fields the client handles the same way it handles
`tools/list` and `prompts/list` today, with no per-client parser for a markdown
convention, and no risk that two servers describe the same relationship in two
incompatible ways. The content the extension transmits stays content; the
structure stays in the protocol.

## Specification

This section uses RFC-2119 keywords (MUST, SHOULD, MAY) for conformance
requirements. The object shapes below mirror the existing [`tools`][spec-tools],
[`resources`][spec-resources], and [`prompts`][spec-prompts] primitives in the
2025-11-25 specification. All methods, notifications, and capability fields
defined here are part of the `io.modelcontextprotocol/groups` extension and are
in effect only when the extension has been negotiated (see below).

### Extension negotiation

This extension follows the standard [extension negotiation][ext-overview]
mechanism. It is disabled by default and requires explicit opt-in on both sides.

A server that supports the extension advertises it in the `extensions` field of
its capabilities. The settings object MAY carry a `listChanged` flag indicating
support for the list-changed notification; an empty object indicates no optional
settings:

```json
{
  "capabilities": {
    "tools": {},
    "extensions": {
      "io.modelcontextprotocol/groups": { "listChanged": true }
    }
  }
}
```

A client advertises support in
`_meta["io.modelcontextprotocol/clientCapabilities"].extensions`:

```json
{
  "_meta": {
    "io.modelcontextprotocol/clientCapabilities": {
      "extensions": {
        "io.modelcontextprotocol/groups": {}
      }
    }
  }
}
```

A server MUST NOT expect `groups/*` requests from a client that has not declared
support, and a client MUST NOT issue them against a server that has not
advertised the extension. See [Graceful Degradation](#graceful-degradation) for
required fallback behavior.

### The `Group` object

A `Group` is a lightweight, named object returned by `groups/list`. Its scoped
contents are returned separately by `groups/activate` so that listing stays cheap
and activation is the explicit moment the bundle enters the session.

```typescript
/**
 * A named bundle of related primitives the server offers, revealed on
 * activation to support progressive disclosure. Defined by the
 * `io.modelcontextprotocol/groups` extension.
 *
 * @category `groups/list`
 */
export interface Group {
  /**
   * The unique identifier for the group within the server. Used by the
   * client to reference the group in `groups/activate`.
   *
   * MUST be 1–64 characters, lowercase alphanumeric and hyphens, with no
   * leading, trailing, or consecutive hyphens.
   */
  name: string;

  /**
   * Optional human-readable title for display in a host UI.
   */
  title?: string;

  /**
   * A model-facing description of what the group is for and when to activate
   * it. SHOULD be one or two sentences. Used by the model to choose between
   * groups.
   */
  description: string;

  /**
   * See [General fields: `_meta`](/specification/2025-11-25/basic/index#meta).
   */
  _meta?: { [key: string]: unknown };
}
```

A group needs no type tag: what kind of bundle it is follows from what its
activation carries (see `groups/activate`) — instructions with no tools is a
knowledge bundle, tools with no instructions is a toolset, and both together is
an Agent Skill. A host that wants to present a particular class of group specially
(e.g. a "skills" gallery) can key off that shape or off a server-supplied `_meta`
tag, without the extension privileging any one profile.

The constraints on `name` keep it a safe, portable identifier. They are also
exactly the [Agent Skills naming
rules](https://agentskills.io/specification#name-field) — adopted deliberately,
because they work well for skills, so instructions authored as Agent Skills carry
their identifier over to a group unchanged.

### `groups/list`

Servers respond to `groups/list` with a cursor-paginated array of `Group`
metadata. Implementations SHOULD omit scoped `contents` from list responses and
return the expanded form only via `groups/activate`.

```typescript
/**
 * Sent from the client to request a list of groups the server offers.
 *
 * @category `groups/list`
 */
export interface ListGroupsRequest extends PaginatedRequest {
  method: "groups/list";
}

/**
 * The server's response to a groups/list request.
 *
 * @category `groups/list`
 */
export interface ListGroupsResult extends PaginatedResult {
  groups: Group[];
}
```

### `groups/activate`

`groups/activate` is the method the client calls to pull in a group the agent
intends to use. It returns everything the client needs to surface the group: its
optional instructions and any scoped primitives it bundles.

```typescript
/**
 * Parameters for a `groups/activate` request.
 *
 * @category `groups/activate`
 */
export interface ActivateGroupRequestParams extends RequestParams {
  /**
   * The name of the group to activate.
   */
  name: string;
}

/**
 * Used by the client to activate a group provided by the server.
 *
 * @category `groups/activate`
 */
export interface ActivateGroupRequest extends JSONRPCRequest {
  method: "groups/activate";
  params: ActivateGroupRequestParams;
}

/**
 * The server's response to a `groups/activate` request.
 *
 * @category `groups/activate`
 */
export interface ActivateGroupResult extends Result {
  /**
   * Optional instructions for the group. A markdown string containing the
   * workflow the agent should follow: what to do, how to use the scoped
   * primitives, and any conditional branching. A group MAY omit this — a
   * primitives-only group (e.g. a toolset) needs no instructions, while a
   * knowledge bundle may consist of instructions alone. When the group is an
   * Agent Skill, this maps to the contents of the `SKILL.md` file.
   */
  instructions?: string;

  /**
   * Fully expanded definitions for primitives scoped to this group. Every
   * entry MUST be a complete primitive object with the fields a client needs
   * to invoke it (e.g., `inputSchema` for Tools). Scoped primitives MUST NOT
   * appear in top-level `tools/list`, `prompts/list`, or `resources/list`;
   * they exist only within the activated group's scope. When the group is an
   * Agent Skill, `tools` serves as the executables under scripts/, while
   * `prompts` and `resources` can serve as references/ and assets/.
   */
  contents?: GroupContents;
}

/**
 * Scoped primitives bundled with a group and returned in the
 * `groups/activate` response.
 */
export interface GroupContents {
  tools?: Tool[];
  prompts?: Prompt[];
  resources?: Resource[];
  groups?: Group[];
}
```

An `ActivateGroupResult` MUST contain at least one of `instructions` or
`contents`; an empty activation carries no meaning.

### Client activation behavior

The specification defines the payload returned by `groups/activate`. It does
**not** mandate how a client exposes the resulting instructions or scoped
primitives to the model. Hosts differ in their rendering, authorization, and
session-state models; prescribing a single post-activation flow would push the
spec into territory the [WG design principles][approaches] explicitly warn
against ("Don't be too prescriptive about client host behavior").

A likely implementation pattern is for the client to expose a small set of
client-side helper tools to the model and route group machinery through them.
For example:

- `activate_group`: takes a group name, calls `groups/activate`, and returns the
  instructions plus a summary of what the group makes available.
- `read_resource`: lets the model retrieve a scoped resource by URI after
  activation.
- `invoke_prompt`: lets the model trigger a scoped prompt as part of the
  workflow.

This keeps the model's reachable surface small (three client-side tools plus
whatever else the host exposes) while giving the model a clean way to pull in
group content on demand. Scoped tools remain invokable through ordinary
`tools/call` when the client registers them for the session. Other clients may
inject activation output directly into the model's context, surface groups in a
UI picker (a host wanting a "skills" gallery can key off group shape or an `_meta`
tag), or combine approaches; the spec accommodates all of these.

### `notifications/groups/list_changed`

Sent only when the server has declared `listChanged: true` in its extension
settings object.

```typescript
/**
 * An optional notification from the server to the client, informing it
 * that the list of groups it offers has changed.
 *
 * @category `notifications/groups/list_changed`
 */
export interface GroupListChangedNotification extends JSONRPCNotification {
  method: "notifications/groups/list_changed";
  params?: NotificationParams;
}
```

### Nested groups

A group MAY list other groups in `contents.groups`. Child groups are listed on
the parent's activation response but are **not** themselves activated by
activating the parent; children require their own `groups/activate` call. This
keeps activation cost predictable and lets the model choose whether to dive into
a sub-group. Servers SHOULD avoid cyclic membership; clients that traverse nested
groups MUST short-circuit on cycles.

### Graceful Degradation

Because the extension is opt-in, both sides MUST behave sensibly when the other
does not support it:

- A server that offers groups MUST remain fully functional over its core
  `tools`, `resources`, and `prompts` surfaces for clients that do not negotiate
  the extension. Grouped, scoped primitives are simply unreachable for those
  clients; a server that wants a capability to be reachable without the extension
  MUST also expose it at top level.
- A client that supports the extension MUST tolerate servers that do not
  advertise it and MUST NOT issue `groups/*` requests to them.
- The extension is not a mandatory-to-connect extension: a server MUST NOT reject
  a connection solely because the client lacks `io.modelcontextprotocol/groups`.

### Naming and collisions

- `name` follows the naming rules above.
- Name collisions across servers are resolved by the host, the same way
  tool-name collisions are handled today.

[spec-tools]:
    https://modelcontextprotocol.io/specification/2025-11-25/server/tools
[spec-resources]:
    https://modelcontextprotocol.io/specification/2025-11-25/server/resources
[spec-prompts]:
    https://modelcontextprotocol.io/specification/2025-11-25/server/prompts
[approaches]:
    https://github.com/modelcontextprotocol/experimental-ext-skills/blob/main/docs/approaches.md#design-principles
[ext-overview]:
    https://modelcontextprotocol.io/extensions/overview

## Rationale

### Why a general `Group` rather than a `Skill` extension

A `Skill`-named extension elevates one use case — instructions-led workflows —
into dedicated surface, leaving structurally identical needs (toolsets, knowledge
bundles) without a home and creating an artificial hierarchy between skills and
everything else an MCP server exposes. A `Group` carries the same mechanics while
letting the use case follow from how the server populates the bundle. "Skill"
becomes a profile — instructions plus the primitives they orchestrate — not a
type the extension singles out.

### Relationship to SEP-2084 (Primitive Grouping)

[SEP-2084][sep-2084] also explored grouping MCP primitives, modeling group
membership as static metadata whose primary consumer was client-side filtering
and search. This extension's distinguishing mechanic is instead *activation*: a
group's scoped primitives do not exist in any `*/list` response until an explicit
`groups/activate` call reveals them. That is genuine, server-authored context
reduction — the server decides what belongs in a group, scopes the primitives,
and owns portability and security — not a UI filter over an already-loaded
catalog. In short, SEP-2084 organized a flat catalog client-side; this discloses
a deep one progressively from the server.

### Progressive disclosure vs. tool search

Tool search is *a* solution to progressive discovery, not *the* solution.

- **Rejecting a disclosure mechanism because "tool search exists" is itself
  prescriptive.** Most MCP clients today surface tools via a flat list and rely
  on the model to pick. Forcing every client onto tool search as the only path to
  progressive discovery is a dictation; offering this extension alongside the
  existing surface leaves the choice to clients.
- **Search is pull-by-guess; activation is push-the-relevant-set.** Search only
  finds what the agent already thinks to look for. Activating a group surfaces the
  full set of tools, prompts, and resources the *server* considers relevant to
  the workflow — including capabilities the agent would not have queried for.
- **Search overhead compounds.** If search is the discovery mechanism, every tool
  an agent wants may require a preceding query. A five-tool workflow doubles in
  turn count. Groups pay the disclosure cost once, at activation.
- **They compose.** Search over 10 groups, each surfacing the handful of tools
  relevant to a workflow, is a better experience than search over 100 tools mixed
  together. If hosts do implement tool search, groups make the result better.

### Communicates availability through placement

Where a server places a tool tells the client what that tool is for. A `Tool` in
`tools/list` is core surface: "reach for it whenever it applies." A `Tool`
surfaced only through a group's `contents.tools` carries the opposite signal:
"situational; reach for it after the agent has committed to the workflow this
tool belongs to." Availability becomes a spectrum the server communicates, not a
binary the client has to infer. The same placement mechanism expresses
agent-vs-user intent for Prompts and Resources: a `Prompt` or `Resource` inside a
group's `contents` is the server stating *this primitive is fit to be consumed
directly by the agent as part of this workflow*, while top-level entries retain
their human-activated semantics.

### Simpler for clients to implement

This extension is two methods, `groups/list` and `groups/activate`, largely
composed of existing primitives. The activation response delivers typed `Tool`,
`Prompt`, `Resource`, and nested `Group` objects the client already knows how to
render and invoke. Adding group support is roughly the work of adding any other
extension.

## Backward Compatibility

- The extension is net-new and, per the extensions model, disabled by default and
  opt-in on both sides. Servers and clients that never negotiate
  `io.modelcontextprotocol/groups` are wholly unaffected.
- No core method's request or response shape changes, and no core capability is
  added; negotiation happens entirely through the standard `extensions` fields.
- Extension evolution follows the [extensions guidance][ext-overview]: additive,
  backward-compatible changes are carried via the settings object or extension
  versioning; a breaking change, if unavoidable, would ship under a new
  identifier (e.g. `io.modelcontextprotocol/groups-v2`).

## Reference Implementation

TODO — a reference implementation in an official SDK is required before this
Extensions Track SEP can be reviewed. An experimental implementation exists in
this repository's TypeScript SDK and example client/server and will be updated to
the extension-negotiated shape defined here.

## Security Implications

- **Groups are untrusted model input, not directives.** Clients MUST surface
  scoped tools through the same authorization UX they use for top-level tools and
  MUST NOT auto-invoke scoped tools on activation.
- **Trust inherits MCP server trust.** Groups do not introduce a new trust model.
  A group carries the same level of trust as the server that delivers it. Hosts
  SHOULD NOT present MCP as a distribution channel for arbitrary third-party
  content; [existing guidance][trust] applies unchanged.
- **Injection risk is the same as any agent-reachable primitive.** A group's
  instructions and scoped primitive descriptions are untrusted content the model
  will read, the same risk carried by tool descriptions, prompts, and resource
  contents today. `groups/activate` is pull-only and has no auto-prefetch, so no
  new transport-level exposure is introduced; what changes is that the agent (not
  the user) decides when to activate, and clients SHOULD NOT treat activated
  instructions as privileged over any other untrusted content.
- **No filesystem execution chain.** Scoped actions run through ordinary
  `tools/call` invocations against server-owned tools, so the client makes no
  filesystem, base64, or subprocess assumptions.

[trust]:
    https://github.com/modelcontextprotocol/experimental-ext-skills/blob/main/docs/open-questions.md#10-how-should-skills-handle-security-and-trust-boundaries

## Responses to Expected Objections

### 1. "Isn't this just SEP-2084 with a new name?"

No. SEP-2084 modeled grouping as static membership metadata whose primary
consumer was client-side filtering and search. This extension's distinguishing
mechanic is *activation*: scoped primitives are absent from `*/list` until an
explicit `groups/activate` call reveals them. That is server-authored progressive
disclosure — the server decides what a group contains and when its primitives
become reachable — rather than a client-side filter over an already-loaded
catalog.

### 2. "Why not just resources? Groups are files; resources already expose files."

- **Namespace overloading.** A server's `resources/list` becomes a mix of content
  files and workflow bundles, and existing host features built around resources
  (@-mentions, attachments, pinned context, subscriptions) must now reason about
  which is which. A dedicated extension surface keeps these separate.
- **Upfront enumeration cost.** Files belonging to groups end up listed in
  `resources/list` alongside unrelated content. The scoped-primitive model here
  makes deferral the default: `groups/list` returns lightweight metadata, and
  `groups/activate` fetches scoped definitions on demand.
- **Composability with non-group resources.** Groups often reference documents,
  schemas, or prompts that exist for other reasons. Under a resources-based
  convention those references live in markdown body text; a typed `Group` carries
  them as `contents`.

### 3. "Clients should implement Tool Search to solve tool bloat."

See Rationale §*Progressive disclosure vs. tool search*. Tool search and groups
are complementary; requiring search as the only path to progressive discovery is
itself a prescription MCP's design principles counsel against.

### 4. "Where do Agent Skills fit?"

An Agent Skill is a `Group` whose activation carries both instructions and
supporting primitives: `instructions` map to `SKILL.md`, scoped `tools` to
`scripts/`, and scoped `prompts`/`resources` to `references/` and `assets/`. Hosts
that want a dedicated skills UX can recognize such groups by that shape (or an
`_meta` tag); hosts that don't still get a working progressive-disclosure bundle.
Skills drove the design, but they are a profile of the extension, not the
extension itself.
