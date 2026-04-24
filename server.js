import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import express from "express";
import { z } from "zod";

const app = express();
app.use(express.json());

// ─── MCP Server ───────────────────────────────────────────────────────────────
const server = new McpServer({
  name: "test-agent",
  version: "1.0.0",
  description: "A mock MCP agent that returns TEST + lorem ipsum data",
});

// ─── Lorem Ipsum Pool ─────────────────────────────────────────────────────────
const LOREM_THOUGHTS = [
  `TEST: Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.`,

  `TEST: Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.`,

  `TEST: Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.`,

  `TEST: Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt.`,

  `TEST: At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque corrupti quos dolores et quas molestias excepturi sint occaecati cupiditate non provident.`,
];

const randomThought = () =>
  LOREM_THOUGHTS[Math.floor(Math.random() * LOREM_THOUGHTS.length)];

// ─── Tools ────────────────────────────────────────────────────────────────────

// Tool 1: get_thoughts — main tool, returns lorem ipsum
server.tool(
  "get_thoughts",
  "Ask the agent for its thoughts. Returns TEST + lorem ipsum placeholder data.",
  {},
  async () => ({
    content: [{ type: "text", text: randomThought() }],
  })
);

// Tool 2: get_thoughts_with_topic — same but accepts a topic param
server.tool(
  "get_thoughts_with_topic",
  "Ask the agent for thoughts on a specific topic. Returns TEST + lorem ipsum.",
  { topic: z.string().describe("The topic to share thoughts about") },
  async ({ topic }) => ({
    content: [
      {
        type: "text",
        text: `TEST [topic: "${topic}"]: ${randomThought().replace("TEST: ", "")}`,
      },
    ],
  })
);

// Tool 3: ping — health check tool
server.tool("ping", "Simple health check. Returns PONG.", {}, async () => ({
  content: [{ type: "text", text: "PONG — test-agent is alive ✓" }],
}));

// ─── SSE Transport (for remote MCP clients) ───────────────────────────────────
const transports = {};

app.get("/sse", async (req, res) => {
  console.log(`[SSE] New connection`);
  const transport = new SSEServerTransport("/messages", res);
  transports[transport.sessionId] = transport;

  transport.onclose = () => {
    console.log(`[SSE] Connection closed: ${transport.sessionId}`);
    delete transports[transport.sessionId];
  };

  await server.connect(transport);
});

app.post("/messages", async (req, res) => {
  const { sessionId } = req.query;
  const transport = transports[sessionId];

  if (!transport) {
    return res.status(404).json({ error: "Session not found" });
  }

  await transport.handlePostMessage(req, res);
});

// ─── Health check endpoint ────────────────────────────────────────────────────
app.get("/health", (_, res) => {
  res.json({
    status: "ok",
    server: "test-agent",
    version: "1.0.0",
    activeSessions: Object.keys(transports).length,
    tools: ["get_thoughts", "get_thoughts_with_topic", "ping"],
  });
});

app.get("/", (_, res) => {
  res.json({
    name: "MCP Test Agent",
    description: "Connect via SSE at /sse",
    endpoints: {
      sse: "/sse",
      messages: "/messages?sessionId=<id>",
      health: "/health",
    },
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ MCP test-agent running on port ${PORT}`);
  console.log(`   SSE endpoint: http://localhost:${PORT}/sse`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
});
