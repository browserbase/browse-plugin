# Codex setup

This repository packages the `browse` CLI skill as **Browserbase**. Its plugin name is `browse` and its marketplace name is `browserbase`.

## Install from GitHub

```bash
codex plugin marketplace add browserbase/browse-plugin
codex plugin add browse@browserbase
```

Start a new Codex session to load the skill. Running the CLI requires a local executor, Node.js **22.18.0 or newer**, and npm. The skill checks for `browse` and installs it if needed; you can also install it yourself:

```bash
npm install -g browse
browse --help
```

Local browsing requires Chrome or Chromium. Browserbase cloud sessions require `BROWSERBASE_API_KEY` in the execution environment; installing this skill does not provision credentials or reuse a connected MCP server's credentials.

## Test a checkout

The manifest checks support Node 20, as used in CI. Running `browse` still requires Node 22.18.0 or newer.

```bash
node scripts/validate-template.mjs
node --test scripts/validate-template.test.mjs
codex plugin marketplace add .
codex plugin add browse@browserbase
```

In a new session, ask Browserbase to open `https://example.com` locally, read its title, and close the session.

## Make it available to the workspace

A GitHub merge or release does not replace an existing **Browserbase MCP** workspace listing. That listing is a separately managed MCP connection; this package provides a CLI skill and contains no MCP configuration.

A workspace admin can [import and sync this GitHub marketplace](https://learn.chatgpt.com/docs/enterprise/plugin-management) to distribute the CLI plugin. Updating an existing App-backed listing instead requires its owner or an authorized workspace editor to add the skill through that listing's supported update flow while preserving its App connection. Keep the MCP listing available until the intended replacement has been tested.

The portable manifest is `plugin.json`; OpenAI presentation and local-executor settings live under `extensions.com.openai`. `.codex-plugin/plugin.json` preserves compatibility with older clients. Keep both in sync: the OpenAI extension replaces the compatibility overlay's settings as a whole. See [OpenAI's packaging documentation](https://developers.openai.com/plugins/build/plugins).
