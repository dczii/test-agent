import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import express from "express";
import { randomUUID } from "crypto";
import { z } from "zod";

const app = express();
app.use(express.json());

// ─── Lorem Ipsum Pool ─────────────────────────────────────────────────────────
const LOREM_THOUGHTS = [
  `TEST: Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.`,
  `TEST: Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.`,
  `TEST: Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.`,
  `TEST: Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt.`,
  `TEST: At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque corrupti quos dolores et quas molestias excepturi sint occaecati cupiditate non provident.`,
];

const randomThought = () => LOREM_THOUGHTS[Math.floor(Math.random() * LOREM_THOUGHTS.length)];

// ─── Factory: fresh McpServer per session ────────────────────────────────────
function createMcpServer() {
  const server = new McpServer({
    name: "test-agent",
    version: "1.0.0",
    description: "A mock MCP agent that returns TEST + lorem ipsum data",
  });

  server.tool(
    "get_thoughts",
    "Ask the agent for its thoughts. Returns TEST + lorem ipsum placeholder data.",
    {},
    async () => ({
      content: [{ type: "text", text: randomThought() }],
    }),
  );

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
    }),
  );

  server.tool("ping", "Simple health check. Returns PONG.", {}, async () => ({
    content: [{ type: "text", text: "PONG — test-agent is alive ✓" }],
  }));

  return server;
}

// ─── Streamable HTTP — for Copilot Studio & modern MCP clients ───────────────
const httpSessions = new Map();

app.post("/mcp", async (req, res) => {
  try {
    const sessionId = req.headers["mcp-session-id"];

    let transport;

    if (sessionId && httpSessions.has(sessionId)) {
      transport = httpSessions.get(sessionId);
    } else if (!sessionId && isInitializeRequest(req.body)) {
      const server = createMcpServer();

      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          httpSessions.set(id, transport);
          console.log(`[HTTP] New session: ${id}`);
        },
      });

      transport.onclose = () => {
        const id = transport.sessionId;
        if (id) {
          httpSessions.delete(id);
          console.log(`[HTTP] Session closed: ${id}`);
        }
      };

      await server.connect(transport);
    } else {
      return res.status(400).json({
        error: "Bad request: missing session ID or not an initialize request",
      });
    }

    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("[HTTP] Error:", err);
    if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"];
  if (!sessionId || !httpSessions.has(sessionId)) {
    return res.status(400).json({ error: "Invalid or missing session ID" });
  }
  await httpSessions.get(sessionId).handleRequest(req, res);
});

app.delete("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"];
  if (!sessionId || !httpSessions.has(sessionId)) {
    return res.status(400).json({ error: "Invalid or missing session ID" });
  }
  await httpSessions.get(sessionId).handleRequest(req, res);
});

// ─── SSE — for Claude Desktop & legacy clients ────────────────────────────────
const sseSessions = {};

app.get("/sse", async (req, res) => {
  console.log(`[SSE] New connection`);
  const server = createMcpServer();
  const transport = new SSEServerTransport("/messages", res);
  sseSessions[transport.sessionId] = transport;
  transport.onclose = () => {
    delete sseSessions[transport.sessionId];
  };
  await server.connect(transport);
});

app.post("/messages", async (req, res) => {
  const transport = sseSessions[req.query.sessionId];
  if (!transport) return res.status(404).json({ error: "Session not found" });
  await transport.handlePostMessage(req, res);
});

// ─── Health & root ────────────────────────────────────────────────────────────
app.get("/health", (_, res) => {
  res.json({
    status: "ok",
    server: "test-agent",
    version: "1.0.0",
    transports: { streamableHttp: "/mcp", sse: "/sse" },
    activeSessions: { http: httpSessions.size, sse: Object.keys(sseSessions).length },
    tools: ["get_thoughts", "get_thoughts_with_topic", "ping"],
  });
});

app.get("/", (_, res) => {
  res.json({
    name: "MCP Test Agent",
    transports: {
      "Copilot Studio / modern clients": "POST /mcp",
      "Claude Desktop / legacy clients": "GET /sse",
    },
    health: "/health",
  });
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ MCP test-agent running on port ${PORT}`);
  console.log(`   Streamable HTTP (Copilot Studio): http://localhost:${PORT}/mcp`);
  console.log(`   SSE (Claude Desktop):             http://localhost:${PORT}/sse`);
  console.log(`   Health check:                     http://localhost:${PORT}/health`);
});
