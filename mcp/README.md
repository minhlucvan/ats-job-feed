# ATS Job Feed: Greenhouse, Lever, Ashby & Workday jobs (MCP server)

Jobs from Greenhouse, Lever, Ashby and Workday career pages, plus a new/updated/closed job feed. An [MCP](https://modelcontextprotocol.io) server for Claude, Cursor, VS Code, Windsurf and any MCP client. Runs locally with `npx`.

![ATS Job Feed: Greenhouse, Lever, Ashby & Workday jobs](https://raw.githubusercontent.com/minhlucvan/ats-job-feed/main/assets/out/hero-career-page-job-scraper.png)

## Install
**Claude Desktop / Cursor / Windsurf** (`claude_desktop_config.json`, `.cursor/mcp.json`, ...):
```json
{
  "mcpServers": {
    "ats-job-feed": {
      "command": "npx",
      "args": ["-y", "@minhlucvan/ats-job-feed-mcp"]
    }
  }
}
```
**Claude Code:**
```bash
claude mcp add ats-job-feed -- npx -y @minhlucvan/ats-job-feed-mcp
```

## Tools
| Tool | What it does |
|---|---|
| `search_company_jobs` | Open jobs at one or more companies, filtered by title keywords, location, remote, department or posting date; salary when published. |
| `get_new_jobs` | New, updated and closed jobs since the last check of a named watch (state kept locally). |
| `detect_ats` | Which ATS a career page uses and its board id. |

No API key needed: it reads public endpoints only.

## Try asking
- "Find remote ML engineer roles at Stripe, OpenAI and Ramp posted this week."
- "Watch greenhouse:anthropic and jobs.ashbyhq.com/openai for new "engineer" jobs and tell me what changed since yesterday."

Watches (change feeds) keep a small state file in `~/.cache/ats-job-feed-mcp/` on your machine.

## Also available as an Apify actor
Scheduled runs, datasets, integrations and no local setup: see the [main README](../README.md).

## License
Apache-2.0. Built by [minhlucvan](https://github.com/minhlucvan): AI agents, MCP servers and data pipelines.
