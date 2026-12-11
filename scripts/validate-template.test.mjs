import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const codexPath = ".codex-plugin/plugin.json";
const edit = (dir, file, change) => {
  const target = path.join(dir, file), json = JSON.parse(readFileSync(target, "utf8"));
  change(json);
  writeFileSync(target, JSON.stringify(json));
};
const cases = [
  ["complete package", () => {}, null],
  ["legacy portable schema", dir => edit(dir, "plugin.json", json => { json.$schema = "https://open-plugins.com/schemas/1.0.0/plugin.schema.json"; }), /Agent Plugins 1.0 schema/],
  ["missing Codex version", dir => edit(dir, codexPath, json => { delete json.version; }), /Codex plugin version must match/],
  ["stale Codex version", dir => edit(dir, codexPath, json => { json.version = "0.0.0"; }), /Codex plugin version must match/],
  ["missing OpenAI metadata", dir => edit(dir, "plugin.json", json => { delete json.extensions; }), /OpenAI plugin interface displayName is required/],
  ["presentation drift", dir => edit(dir, codexPath, json => { json.interface.displayName = "Old listing"; }), /Codex plugin interface must match/],
  ["missing local executor", dir => edit(dir, "plugin.json", json => { delete json.extensions["com.openai"].requires_local_executor; }), /must require a local executor/],
  ["wrong skill directory", dir => edit(dir, codexPath, json => { json.skills = "./missing/"; }), /must declare skills/],
  ["missing skill", dir => rmSync(path.join(dir, "skills/browse/SKILL.md")), /references missing path "skills\/browse\/SKILL.md"/],
  ["missing logo", dir => rmSync(path.join(dir, "assets/logo.svg")), /references missing path "\.\/assets\/logo.svg"/],
  ["missing Codex manifest", dir => rmSync(path.join(dir, codexPath)), /Codex plugin manifest is missing/],
  ["overlong listing subtitle", dir => {
    edit(dir, "plugin.json", json => { json.extensions["com.openai"].interface.shortDescription = "x".repeat(31); });
    edit(dir, codexPath, json => { json.interface.shortDescription = "x".repeat(31); });
  }, /shortDescription must not exceed 30 characters/],
  ["marketplace category drift", dir => edit(dir, ".agents/plugins/marketplace.json", json => { json.plugins[0].category = "Automation"; }), /Codex marketplace category must match/],
];

for (const [name, mutate, error] of cases) test(name, t => {
  const dir = mkdtempSync(path.join(tmpdir(), "browse-plugin-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(root, dir, { recursive: true, filter: source => ![".git", "node_modules"].includes(path.basename(source)) });
  mutate(dir);
  const result = spawnSync(process.execPath, ["scripts/validate-template.mjs"], { cwd: dir, encoding: "utf8", timeout: 10000 });
  assert.ifError(result.error);
  assert.equal(result.status, error ? 1 : 0, result.stdout + result.stderr);
  if (error) assert.match(result.stderr, error);
  else assert.match(result.stdout, /Validation passed/);
});
