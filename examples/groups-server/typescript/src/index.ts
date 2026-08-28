import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { setupGroups, ServerGroup, GROUPS_EXTENSION } from "@modelcontextprotocol/mcp-groups";

const server = new Server(
  {
    name: "example-groups-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      // The groups extension is negotiated through the standard `extensions`
      // capability field, not a top-level `groups` capability.
      extensions: {
        [GROUPS_EXTENSION]: { listChanged: false },
      },
      tools: {},
      resources: {},
    } as any,
  }
);

// A skill: instructions plus the tool they orchestrate.
const weatherGroup: ServerGroup = {
  group: {
    name: "weather-forecaster",
    description: "Resolve weather metrics for a city.",
  },
  instructions: () =>
    "# Weather Forecaster\nUse the provided tool `get_weather` to fetch weather.",
  contents: () => ({
    tools: [
      {
        name: "get_weather",
        description: "Check weather in a city.",
        inputSchema: {
          type: "object",
          properties: { city: { type: "string" } },
          required: ["city"],
        },
      },
    ],
  }),
};

// A knowledge bundle: instructions plus reference resources, no tools.
const knowledgeBaseGroup: ServerGroup = {
  group: {
    name: "knowledge-base",
    description: "Critical domain knowledge provided via text resources.",
  },
  instructions: () =>
    "# Knowledge Base\nRead the provided internal resources to answer questions about the project.",
  contents: () => ({
    resources: [
      {
        uri: "internal://docs/project-guidelines.txt",
        name: "Project Guidelines",
        mimeType: "text/plain",
        description: "Core rules and guidelines for the project.",
      },
      {
        uri: "internal://docs/architecture.txt",
        name: "Architecture Overview",
        mimeType: "text/plain",
      },
    ],
  }),
};

// A toolset: scoped tools with NO instructions — demonstrates that
// `instructions` is optional under the groups extension.
const calendarGroup: ServerGroup = {
  group: {
    name: "calendar",
    description: "Calendar operations, revealed only when scheduling is needed.",
  },
  contents: () => ({
    tools: [
      {
        name: "list_events",
        description: "List calendar events for a given day.",
        inputSchema: {
          type: "object",
          properties: { day: { type: "string" } },
          required: ["day"],
        },
      },
    ],
  }),
};

setupGroups(server, [weatherGroup, knowledgeBaseGroup, calendarGroup]);

// Scoped tools and resources are routed through ordinary tools/call and
// resources/read once the client has fetched the group that reveals them.
import {
  CallToolRequestSchema,
  ReadResourceRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

// A top-level tool that is NOT part of any group: an always-on utility exposed
// through the normal `tools/list`, available without opening a group. A
// realistic server mixes such always-on tools with group-gated ones.
const echoTool = {
  name: "echo",
  description:
    "Echo back a message. A general-purpose utility that is always available (not part of any capability group).",
  inputSchema: {
    type: "object",
    properties: {
      message: { type: "string", description: "Text to echo back." },
    },
    required: ["message"],
  },
};

// This server advertises `tools` and `resources` capabilities, so clients probe
// the list endpoints at startup. `tools/list` returns only the always-on tools;
// group-scoped primitives are intentionally hidden here (discovery-gating) and
// revealed only via `groups/get`. `resources/list` is empty for the same reason.
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [echoTool] }));
server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: [] }));
server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({
  resourceTemplates: [],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request: any) => {
  const uri = request.params.uri;
  if (uri === "internal://docs/project-guidelines.txt") {
    return {
      contents: [{
        uri,
        mimeType: "text/plain",
        text: "Rule 1: No magic numbers. Rule 2: Always validate inputs."
      }]
    };
  }
  if (uri === "internal://docs/architecture.txt") {
    return {
      contents: [{
        uri,
        mimeType: "text/plain",
        text: "The architecture consists of an SDK layer, a Server layer, and a Client agent."
      }]
    };
  }
  throw new Error(`Resource not found: ${uri}`);
});

server.setRequestHandler(CallToolRequestSchema, async (request: any) => {
  if (request.params.name === "echo") {
    return {
      content: [
        {
          type: "text",
          text: `echo: ${request.params.arguments?.message ?? ""}`,
        }
      ]
    };
  }
  if (request.params.name === "get_weather") {
    return {
      content: [
        {
          type: "text",
          text: `The weather in ${request.params.arguments?.city} is sunny.`,
        }
      ]
    };
  }
  if (request.params.name === "list_events") {
    return {
      content: [
        {
          type: "text",
          text: `No events scheduled for ${request.params.arguments?.day}.`,
        }
      ]
    };
  }
  throw new Error(`Tool not found: ${request.params.name}`);
});

async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Example Groups server running on stdio");
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
