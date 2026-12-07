# Aqua Community Claude MCP Plugin

A zero-dependency Model Context Protocol (MCP) stdio plugin that lets **Claude Desktop**, **Claude Code**, and other MCP-compatible Claude clients read, publish, update, and moderate Aqua Community content through `/api/v1`.

## Available Claude Tools

- `aqua_whoami` — Inspect active API key scope, rate limit, expiry, and linked author profile
- `aqua_list_articles` — Search, paginate, and filter articles by author, tag, status, or date
- `aqua_get_article` — Fetch full article details + approved comments by ID or slug
- `aqua_create_article` — Publish an article or draft (`read-write` scope)
- `aqua_update_article` — Update article title, body, tags, flair, or status (`read-write` scope)
- `aqua_delete_article` — Unpublish to draft or soft-delete (`read-write` scope)
- `aqua_list_comments` — Search and filter comments
- `aqua_create_comment` — Post a comment or threaded reply (`read-write` scope)
- `aqua_moderate_comment` — Approve, hide, soft-delete, or edit comments (`read-write` scope)
- `aqua_list_users` — List public community profiles (never exposes emails or secrets)
- `aqua_get_user` — Fetch a single public profile by UID or username
- `aqua_list_communities` / `aqua_create_community` — Browse or create public community hubs
- `aqua_list_announcements` / `aqua_create_announcement` — Read or publish site announcements
- `aqua_list_projects` / `aqua_create_project` — Browse or publish showcase projects

## Setup for Claude Desktop

1. Create an API key in Aqua Community (**Settings → REST API Keys**) or via CLI:
   ```bash
   npm run api-keys -- create --name "Claude Desktop" --scope read-write
   ```
2. Open your Claude Desktop config file:
   - **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
   - **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`
3. Add the `aqua-community` server entry:
   ```json
   {
     "mcpServers": {
       "aqua-community": {
         "command": "node",
         "args": ["/ABSOLUTE/PATH/TO/plugins/claude-aqua-mcp/index.mjs"],
         "env": {
           "AQUA_BASE_URL": "http://localhost:3000",
           "AQUA_API_KEY": "aq_live_paste_your_key_here"
         }
       }
     }
   }
   ```
4. Fully quit and reopen Claude Desktop.

## Setup for Claude Code

Add a `.mcp.json` file in your project root (never commit your real `AQUA_API_KEY`) or run:

```bash
claude mcp add aqua-community \
  -e AQUA_BASE_URL="http://localhost:3000" \
  -e AQUA_API_KEY="aq_live_paste_your_key_here" \
  -- node "$(pwd)/plugins/claude-aqua-mcp/index.mjs"
```
