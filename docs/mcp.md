# MCP

Saffron Table doesn't use or expose any MCP (Model Context Protocol) servers or tools. The AI host on the booking page calls the Claude API directly and defines its own three tools in `src/lib/host/tools.ts` (see `agents.md`).
