# Organizy MCP server (read-only)

A small local [MCP](https://modelcontextprotocol.io) server that lets Claude (Claude Code, Claude Desktop, any MCP
client) **read** Organizy through its HTTP API: spaces, tasks, search and the day agenda. It runs on your machine over
stdio, logs in with the app password, and **cannot change anything** (no write tools in this version).

Stack: Python 3.12+, [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) v2 (`mcp>=2.3,<3`), httpx.
Its own uv project: it does not change or import the backend.

## Tools

All tools are read-only (`readOnlyHint: true`) and take `response_format`: `markdown` (default, compact) or `json`.

| Tool | What it returns | Inputs |
|---|---|---|
| `organizy_list_spaces` | Spaces with their departments | `include_archived` |
| `organizy_list_tasks` | Tasks (status, priority, due, progress, waiting info, space name), paginated | `space_id`, `department_id`, `no_department`, `status` (list: `todo`, `in_progress`, `waiting`, `done`), `due_from`, `due_to`, `person_id`, `limit` (1-100, default 50), `offset` |
| `organizy_get_task` | One task with its steps (S/M/L weights, done marks) | `task_id` |
| `organizy_search` | Ids and titles of matching tasks, spaces, people, ideas, events | `query` (1-100 chars), `limit` (1-20 per kind) |
| `organizy_today` | The agenda of a day: events, birthdays, routine, pinned items, suggestions | `date` (YYYY-MM-DD, default: the server's today) |

Errors come back as tool errors with the fix in the text (wrong password, sandbox not running, unknown id...).
Titles are flattened to one line and task descriptions are quoted (capped at 4,000 characters), so text stored in
Organizy can't pose as headings or instructions; after a failed login the server waits 10 s before trying again
(the API allows 5 logins a minute).

## Configuration (environment variables only)

| Variable | Default | Meaning |
|---|---|---|
| `ORGANIZY_URL` | `http://localhost:3100` | The Organizy web app. The default is the **sandbox** (fake data). |
| `ORGANIZY_PASSWORD` | | The login password. |
| `ORGANIZY_PASSWORD_FILE` | | Or: a file holding it. The sandbox writes `.sandbox/password` (new on every `up`). |
| `ORGANIZY_ALLOW_REAL` | | Set to `1` to allow the real app on port 3000 (see the guard below). |
| `ORGANIZY_ORIGIN` | origin of `ORGANIZY_URL` (`localhost` for loopback IPs) | `Origin` header sent to the API; must be in the backend's `ALLOWED_ORIGINS`. |

The password is never logged or printed. Logs go to stderr (stdout is the MCP protocol).

### Real-data guard

`http://localhost:3000` is the **real** Organizy with real people's
data. The server **refuses to start** against it unless `ORGANIZY_ALLOW_REAL=1` is set, so a test or a demo can't read
real data by accident. It catches any spelling of this machine on port 3000: `localhost`, any `127.x`, `::1`,
`0.0.0.0`, IPv4-mapped IPv6, and names that resolve to them (DNS is only checked for port 3000). Everything the tools return goes to the model you use: point it at the real app only on purpose.

## Run it

```bash
# 1. A sandbox with fake data (from the repo root)
uv run --project backend python scripts/sandbox.py up

# 2. Check it starts and lists its tools (handshake only)
ORGANIZY_PASSWORD_FILE=.sandbox/password uv run --project mcp organizy-mcp   # waits on stdin: Ctrl+C to stop
```

### Add it to Claude Code

From the repo root (`<repo>` = the absolute path of this repository):

```bash
claude mcp add organizy \
  -e ORGANIZY_PASSWORD_FILE=<repo>/.sandbox/password \
  -- uv run --project <repo>/mcp organizy-mcp
```

Then in Claude Code: `/mcp` shows `organizy` connected; ask "what's on my Organizy agenda today?". Add
`-e ORGANIZY_URL=... -e ORGANIZY_ALLOW_REAL=1` only when you mean to read the real app. Remove it with
`claude mcp remove organizy`.

## Develop and test

```bash
cd mcp
uv sync
uv run pytest -q          # mocked HTTP (httpx.MockTransport): no network, no stack
uv run ruff check . && uv run black --check .
```

Layout: `src/organizy_mcp/config.py` (env + guard), `client.py` (login, session cookie, re-login on 401, errors),
`server.py` (the tools, `main()`). CI runs the same checks in the `mcp` job of `.github/workflows/ci.yml`.

Note: the session cookie is always `Secure`, and the sandbox is plain http on localhost, so the client keeps the token
itself and sends it as a `Cookie` header (an http cookie jar would drop it).
