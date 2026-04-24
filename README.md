# MCP Test Agent

A mock MCP server that returns `TEST` + lorem ipsum data. Useful for testing MCP integrations without a real AI backend.

## Tools

| Tool | Description |
|------|-------------|
| `get_thoughts` | Returns random lorem ipsum thought prefixed with `TEST:` |
| `get_thoughts_with_topic` | Same, but accepts a `topic` string param |
| `ping` | Health check — returns `PONG` |

## Run Locally

```bash
npm install
npm start
# Server runs on http://localhost:3000
```

Test it:
```bash
curl http://localhost:3000/health
```

## Deploy to Railway

1. Push this repo to GitHub
2. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo**
3. Select this repo — Railway auto-detects the Dockerfile
4. Once deployed, grab your public URL (e.g. `https://mcp-test-agent.railway.app`)

## Connect to Claude

### Claude Desktop (`~/Library/Application Support/Claude/claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "test-agent": {
      "url": "https://your-app.railway.app/sse"
    }
  }
}
```

### Anthropic API
```javascript
mcp_servers: [
  {
    type: "url",
    url: "https://your-app.railway.app/sse",
    name: "test-agent"
  }
]
```

### Claude Code
```bash
claude mcp add test-agent --url https://your-app.railway.app/sse
```

## Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Server info |
| `/sse` | GET | MCP SSE connection |
| `/messages?sessionId=<id>` | POST | MCP message handler |
| `/health` | GET | Health check |
