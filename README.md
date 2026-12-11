# browse plugin marketplace

Install the [`browse`](https://github.com/browserbase/stagehand/tree/main/packages/cli) CLI as a native plugin in Claude Code, Cursor, Codex, Grok, Muse Code, Gemini CLI, Google Antigravity, and OpenCode.

This repo has no application code. It's a set of static JSON manifests that let each agent marketplace install and SHA-pin the `browse` plugin, plus the skill that teaches the agent to drive `browse` from the shell.

## What's inside

| Path | Marketplace format |
|------|--------------------|
| `.claude-plugin/marketplace.json` | Claude Code marketplace |
| `.codex-plugin/plugin.json` | Codex plugin |
| `.cursor-plugin/marketplace.json` | Cursor marketplace |
| `.agents/plugins/marketplace.json` | Generic `.agents` marketplace |
| `.grok-plugin/plugin.json` | Grok plugin |
| `.muse-plugin/plugin.json` | Muse Code native plugin (uses the `.agents` marketplace above) |
| `gemini-extension.json` | Gemini CLI extension (`GEMINI.md` context file) |
| `.antigravity-plugin/plugin.json` | Google Antigravity marketplace |
| `opencode/` | OpenCode npm plugin (`@browserbasehq/opencode`) |

See [`docs/add-a-plugin.md`](docs/add-a-plugin.md) for the full repo layout and how to update the plugin.

## Quick start

- **Claude Code**: add this repo as a plugin marketplace, then install the `browse` plugin.
- **Cursor**: add the marketplace, then install `browse`.
- **Codex**: add this repo with `codex plugin marketplace add browserbase/browse-plugin`, then run `codex plugin add browse@browserbase`. See [Codex setup](docs/codex.md) for desktop and workspace distribution.
- **Grok**: add the repo as a plugin marketplace and install `browse`.
- **Muse Code**: install the native plugin from a local checkout or the marketplace. See [Muse Code setup](docs/muse-code.md).
- **Gemini CLI**: install this repo as an extension (`gemini-extension.json` + `GEMINI.md`).
- **Antigravity**: install with `agy plugin install https://github.com/browserbase/browse-plugin`.
- **OpenCode**: `opencode plugin add @browserbasehq/opencode` or add `"@browserbasehq/opencode"` to `plugins` in your `opencode.jsonc`. Then install the CLI: `npm install -g browse`.

Then just ask your agent:

- *"Go to Hacker News and get the top 5 stories."*
- *"Fill out the signup form on example.com."*
- *"Take a screenshot of localhost:3000."*

The CLI requires Node.js 22.18.0 or newer and npm. No local server, no build step, no API key required for local browsing.

### Browserbase cloud (optional)

Remote stealth sessions, proxies, and CAPTCHA solving use a Browserbase API key:

```bash
export BROWSERBASE_API_KEY="your-api-key"
```

Get a key at [browserbase.com/settings](https://browserbase.com/settings). Local mode uses Chrome/Chromium on your machine and needs no key.

## Resources

- [browse CLI](https://github.com/browserbase/stagehand/tree/main/packages/cli)
- [Adding or updating the plugin](docs/add-a-plugin.md)
- [Browserbase](https://browserbase.com)
