#!/usr/bin/env node

import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";
import { isDeepStrictEqual } from "node:util";
import { computeExpectedGemini, GEMINI_PATH } from "./gemini-sync.mjs";
import { getSourceVersion, replaceVersion, VERSION_TARGET_PATHS, SOURCE_VERSION_PATH } from "./version-sync.mjs";

const repoRoot = process.cwd();
const errors = [];
const warnings = [];

const pluginNamePattern = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;
const marketplaceNamePattern = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function addError(message) {
  errors.push(message);
}

function addWarning(message) {
  warnings.push(message);
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureDirectory(targetPath, context) {
  try {
    const stat = await fs.stat(targetPath);
    if (!stat.isDirectory()) {
      addError(`${context} exists but is not a directory: ${targetPath}`);
      return false;
    }
    return true;
  } catch {
    addError(`${context} directory is missing: ${targetPath}`);
    return false;
  }
}

async function readJsonFile(filePath, context) {
  let raw;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch {
    addError(`${context} is missing: ${filePath}`);
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    addError(`${context} contains invalid JSON (${filePath}): ${error.message}`);
    return null;
  }
}

function normalizeNewlines(content) {
  return content.replace(/\r\n/g, "\n");
}

function parseFrontmatter(content) {
  const normalized = normalizeNewlines(content);
  if (!normalized.startsWith("---\n")) {
    return null;
  }

  const closingIndex = normalized.indexOf("\n---\n", 4);
  if (closingIndex === -1) {
    return null;
  }

  const frontmatterBlock = normalized.slice(4, closingIndex);
  const fields = {};

  for (const line of frontmatterBlock.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const separator = line.indexOf(":");
    if (separator === -1) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    fields[key] = value;
  }

  return fields;
}

async function walkFiles(dirPath) {
  const files = [];
  const stack = [dirPath];

  while (stack.length > 0) {
    const current = stack.pop();
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(entryPath);
      } else if (entry.isFile()) {
        files.push(entryPath);
      }
    }
  }

  return files;
}

function isSafeRelativePath(value) {
  if (typeof value !== "string" || value.length === 0) {
    return false;
  }
  if (value.startsWith("http://") || value.startsWith("https://")) {
    return true;
  }
  if (path.isAbsolute(value)) {
    return false;
  }
  const normalized = path.posix.normalize(value.replace(/\\/g, "/"));
  return !normalized.startsWith("../") && normalized !== "..";
}

function extractPathValues(value) {
  if (typeof value === "string") {
    return [value];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => extractPathValues(entry));
  }

  if (value && typeof value === "object") {
    const candidates = [];
    if (typeof value.path === "string") {
      candidates.push(value.path);
    }
    if (typeof value.file === "string") {
      candidates.push(value.file);
    }
    return candidates;
  }

  return [];
}

async function validateReferencedPath(pluginDir, fieldName, pathValue, pluginName) {
  if (pathValue.startsWith("http://") || pathValue.startsWith("https://")) {
    return;
  }

  if (!isSafeRelativePath(pathValue)) {
    addError(
      `${pluginName}: field "${fieldName}" has invalid path "${pathValue}". Use a relative path without ".." or absolute prefixes.`
    );
    return;
  }

  const resolved = path.resolve(pluginDir, pathValue);
  const exists = await pathExists(resolved);
  if (!exists) {
    addError(`${pluginName}: field "${fieldName}" references missing path "${pathValue}".`);
  }
}

async function validateFrontmatterFile(filePath, componentName, requiredKeys, pluginName) {
  const content = await fs.readFile(filePath, "utf8");
  const parsed = parseFrontmatter(content);
  const relativeFile = path.relative(repoRoot, filePath);

  if (!parsed) {
    addError(`${pluginName}: ${componentName} file missing YAML frontmatter: ${relativeFile}`);
    return;
  }

  for (const key of requiredKeys) {
    if (!parsed[key] || parsed[key].length === 0) {
      addError(`${pluginName}: ${componentName} file missing "${key}" in frontmatter: ${relativeFile}`);
    }
  }
}

async function validateComponentFrontmatter(pluginDir, pluginName) {
  const rulesDir = path.join(pluginDir, "rules");
  if (await pathExists(rulesDir)) {
    const files = await walkFiles(rulesDir);
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (ext === ".md" || ext === ".mdc" || ext === ".markdown") {
        await validateFrontmatterFile(file, "rule", ["description"], pluginName);
      }
    }
  }

  const skillsDir = path.join(pluginDir, "skills");
  if (await pathExists(skillsDir)) {
    const files = await walkFiles(skillsDir);
    for (const file of files) {
      if (path.basename(file) === "SKILL.md") {
        await validateFrontmatterFile(file, "skill", ["name", "description"], pluginName);
      }
    }
  }

  const agentsDir = path.join(pluginDir, "agents");
  if (await pathExists(agentsDir)) {
    const files = await walkFiles(agentsDir);
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (ext === ".md" || ext === ".mdc" || ext === ".markdown") {
        await validateFrontmatterFile(file, "agent", ["name", "description"], pluginName);
      }
    }
  }

  const commandsDir = path.join(pluginDir, "commands");
  if (await pathExists(commandsDir)) {
    const files = await walkFiles(commandsDir);
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      if (ext === ".md" || ext === ".mdc" || ext === ".markdown" || ext === ".txt") {
        await validateFrontmatterFile(file, "command", ["name", "description"], pluginName);
      }
    }
  }
}

function resolveMarketplaceSource(source, pluginRoot) {
  if (typeof source !== "string" || source.length === 0) {
    return null;
  }
  if (!pluginRoot) {
    return source;
  }
  const normalizedRoot = pluginRoot.replace(/\\/g, "/").replace(/\/+$/, "");
  const normalizedSource = source.replace(/\\/g, "/");
  if (normalizedSource === normalizedRoot || normalizedSource.startsWith(`${normalizedRoot}/`)) {
    return normalizedSource;
  }
  return `${normalizedRoot}/${normalizedSource}`;
}

async function main() {
  const marketplacePath = path.join(repoRoot, ".cursor-plugin", "marketplace.json");
  const marketplace = await readJsonFile(marketplacePath, "Marketplace manifest");
  if (!marketplace) {
    summarizeAndExit();
    return;
  }

  if (typeof marketplace.name !== "string" || !marketplaceNamePattern.test(marketplace.name)) {
    addError(
      'Marketplace "name" must be lowercase kebab-case and start/end with an alphanumeric character.'
    );
  }

  if (!marketplace.owner || typeof marketplace.owner.name !== "string" || marketplace.owner.name.length === 0) {
    addError('Marketplace "owner.name" is required.');
  }

  if (!Array.isArray(marketplace.plugins) || marketplace.plugins.length === 0) {
    addError('Marketplace "plugins" must be a non-empty array.');
    summarizeAndExit();
    return;
  }

  const pluginRoot = marketplace.metadata?.pluginRoot;
  if (pluginRoot !== undefined) {
    if (typeof pluginRoot !== "string" || !isSafeRelativePath(pluginRoot)) {
      addError('Marketplace "metadata.pluginRoot" must be a safe relative path.');
    } else {
      const pluginRootAbs = path.join(repoRoot, pluginRoot);
      await ensureDirectory(pluginRootAbs, 'Marketplace "metadata.pluginRoot"');
    }
  }

  const seenNames = new Set();
  for (const [index, entry] of marketplace.plugins.entries()) {
    const label = `plugins[${index}]`;

    if (!entry || typeof entry !== "object") {
      addError(`${label} must be an object.`);
      continue;
    }

    if (typeof entry.name !== "string" || !pluginNamePattern.test(entry.name)) {
      addError(`${label}.name must be lowercase and use only alphanumerics, hyphens, and periods.`);
      continue;
    }

    if (seenNames.has(entry.name)) {
      addError(`Duplicate plugin name in marketplace manifest: "${entry.name}"`);
    }
    seenNames.add(entry.name);

    const sourcePath = resolveMarketplaceSource(entry.source, pluginRoot ?? "");
    if (!sourcePath) {
      addError(`${label}.source must be a string path.`);
      continue;
    }
    if (!isSafeRelativePath(sourcePath)) {
      addError(`${label}.source is not a safe relative path: "${sourcePath}"`);
      continue;
    }

    const pluginDir = path.join(repoRoot, sourcePath);
    const pluginDirExists = await ensureDirectory(pluginDir, `${label}.source`);
    if (!pluginDirExists) {
      continue;
    }

    const manifestPath = path.join(pluginDir, ".cursor-plugin", "plugin.json");
    const pluginManifest = await readJsonFile(manifestPath, `${entry.name} plugin manifest`);
    if (!pluginManifest) {
      continue;
    }

    if (typeof pluginManifest.name !== "string" || !pluginNamePattern.test(pluginManifest.name)) {
      addError(
        `${entry.name}: "name" in plugin.json must be lowercase and use only alphanumerics, hyphens, and periods.`
      );
    }

    if (pluginManifest.name && pluginManifest.name !== entry.name) {
      addError(
        `${entry.name}: marketplace entry name does not match plugin.json name ("${pluginManifest.name}").`
      );
    }

    const manifestFields = ["logo", "rules", "skills", "agents", "commands", "hooks", "mcpServers"];
    for (const field of manifestFields) {
      const values = extractPathValues(pluginManifest[field]);
      for (const value of values) {
        await validateReferencedPath(pluginDir, field, value, entry.name);
      }
    }

    await validateComponentFrontmatter(pluginDir, entry.name);

    const hooksPath = path.join(pluginDir, "hooks", "hooks.json");
    if (!(await pathExists(hooksPath))) {
      addWarning(`${entry.name}: no hooks/hooks.json file found (only needed when using hooks).`);
    }

    const mcpPath = path.join(pluginDir, "mcp.json");
    if (!(await pathExists(mcpPath))) {
      addWarning(`${entry.name}: no mcp.json file found (only needed when using MCP servers).`);
    }
  }

  await validateCodexPlugin();
  await validateAntigravityPlugin();
  await validateMusePlugin();
  await validateGeminiSync();
  await validateVersionSync();

  summarizeAndExit();
}

async function validateCodexPlugin() {
  const portable = await readJsonFile(path.join(repoRoot, "plugin.json"), "Portable plugin manifest");
  const codex = await readJsonFile(path.join(repoRoot, ".codex-plugin", "plugin.json"), "Codex plugin manifest");
  if (!portable || !codex) return;
  if (portable.$schema !== "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json") {
    addError("plugin.json must declare the Agent Plugins 1.0 schema.");
  }
  if (portable.name !== "browse") addError('Portable plugin must use name "browse".');
  for (const field of ["name", "version", "description", "author", "homepage", "repository", "license", "keywords"]) {
    if (!isDeepStrictEqual(codex[field], portable[field])) {
      addError(`Codex plugin ${field} must match plugin.json.`);
    }
  }
  const openai = portable.extensions?.["com.openai"];
  if (openai?.requires_local_executor !== true || codex.requires_local_executor !== true) {
    addError("Both plugin manifests must require a local executor for the browse CLI.");
  }
  const presentation = openai?.interface;
  if (!isDeepStrictEqual(codex.interface, presentation)) {
    addError("Codex plugin interface must match plugin.json extensions.com.openai.interface.");
  }
  for (const field of ["displayName", "shortDescription", "longDescription", "developerName", "category", "websiteURL", "logo"]) {
    if (typeof presentation?.[field] !== "string" || !presentation[field].trim()) {
      addError(`OpenAI plugin interface ${field} is required.`);
    }
  }
  if (typeof presentation?.shortDescription === "string" && [...presentation.shortDescription].length > 30) {
    addError("OpenAI plugin shortDescription must not exceed 30 characters.");
  }
  if (presentation?.category !== "Developer Tools") addError('OpenAI browse category must be "Developer Tools".');
  if (typeof presentation?.logo === "string" && presentation.logo.trim()) {
    await validateReferencedPath(repoRoot, "interface.logo", presentation.logo, "Codex browse");
  }
  if (codex.skills !== "./skills/") addError('Codex plugin must declare skills "./skills/".');
  await validateReferencedPath(repoRoot, "skills", "skills/browse/SKILL.md", "Codex browse");
  const marketplace = await readJsonFile(path.join(repoRoot, ".agents", "plugins", "marketplace.json"), "Codex marketplace");
  const entry = Array.isArray(marketplace?.plugins) ? marketplace.plugins.find((plugin) => plugin?.name === "browse") : null;
  if (entry?.category !== presentation?.category) addError("Codex marketplace category must match the plugin interface.");
}

async function validateAntigravityPlugin() {
  const manifest = await readJsonFile(
    path.join(repoRoot, ".antigravity-plugin", "plugin.json"), "Antigravity plugin manifest"
  );
  if (!manifest) return;

  if (manifest.name !== "browse") {
    addError('Antigravity plugin must use name "browse".');
  }
  for (const field of ["displayName", "description", "logo"]) {
    if (typeof manifest[field] !== "string" || !manifest[field].trim()) {
      addError(`Antigravity plugin ${field} is required.`);
    }
  }
  if (typeof manifest.logo === "string" && manifest.logo.trim()) {
    await validateReferencedPath(repoRoot, "logo", manifest.logo, "Antigravity browse");
  }

  // Antigravity discovers the shared skill from the conventional skills/ directory.
  await validateReferencedPath(repoRoot, "skills", "skills/browse/SKILL.md", "Antigravity browse");
}

async function validateMusePlugin() {
  const manifest = await readJsonFile(
    path.join(repoRoot, ".muse-plugin", "plugin.json"), "Muse plugin manifest"
  );
  if (!manifest) return;

  if (manifest.schemaVersion !== 1 || manifest.name !== "browse") {
    addError('Muse plugin must use schemaVersion 1 and name "browse".');
  }
  if (typeof manifest.displayName !== "string" || !manifest.displayName.trim()) {
    addError("Muse plugin displayName is required.");
  }
  if (manifest.compat?.source !== "native" || manifest.compat?.manifestDir !== ".muse-plugin") {
    addError('Muse plugin compat must declare source "native" and manifestDir ".muse-plugin".');
  }

  const capabilities = manifest.capabilities;
  const skills = capabilities?.skills;
  if (!Array.isArray(skills) || skills.length !== 1 ||
      skills[0]?.id !== "browse" || skills[0]?.path !== "skills/browse/SKILL.md" ||
      skills[0]?.enabledDefault !== true) {
    addError("Muse plugin must enable the shared skills/browse/SKILL.md as its browse skill.");
  } else {
    await validateReferencedPath(repoRoot, "capabilities.skills", skills[0].path, "Muse browse");
  }

  const emptyFamilies = ["commands", "hooks", "mcpServers", "reminders"];
  for (const family of emptyFamilies) {
    if (!Array.isArray(capabilities?.[family]) || capabilities[family].length !== 0) {
      addError(`Muse plugin capabilities.${family} must be an empty array for this skill-only plugin.`);
    }
  }
  for (const family of Object.keys(capabilities ?? {})) {
    if (family !== "skills" && !emptyFamilies.includes(family)) {
      addError(`Muse plugin has an unexpected capability family: ${family}.`);
    }
  }

  const marketplace = await readJsonFile(
    path.join(repoRoot, ".agents", "plugins", "marketplace.json"), "Muse-compatible marketplace"
  );
  const entry = Array.isArray(marketplace?.plugins)
    ? marketplace.plugins.find((plugin) => plugin?.name === "browse") : null;
  if (marketplace?.name !== "browserbase" || entry?.source?.source !== "local" || entry?.source?.path !== ".") {
    addError('The .agents marketplace must list browse at the repository root (source "local", path ".").');
  }
}

async function validateVersionSync() {
  let sourceVersion;
  try {
    sourceVersion = await getSourceVersion(repoRoot);
  } catch (error) {
    addError(`Could not read version from ${SOURCE_VERSION_PATH}: ${error.message}`);
    return;
  }

  for (const relPath of VERSION_TARGET_PATHS) {
    const filePath = path.join(repoRoot, relPath);
    if (!(await pathExists(filePath))) {
      addError(`${relPath} is missing; it must exist and match ${SOURCE_VERSION_PATH}'s version.`);
      continue;
    }

    const raw = await fs.readFile(filePath, "utf8");
    let previousVersion;
    try {
      ({ previousVersion } = replaceVersion(raw, sourceVersion));
    } catch (error) {
      addError(`${relPath}: ${error.message}`);
      continue;
    }

    if (previousVersion !== sourceVersion) {
      addError(
        `${relPath} version "${previousVersion}" does not match ${SOURCE_VERSION_PATH}'s version "${sourceVersion}". Run \`node scripts/sync-version.mjs\` to fix.`
      );
    }
  }
}

async function validateGeminiSync() {
  const geminiPath = path.join(repoRoot, GEMINI_PATH);
  const geminiExtensionPath = path.join(repoRoot, "gemini-extension.json");

  if (!(await pathExists(geminiPath))) {
    if (await pathExists(geminiExtensionPath)) {
      addError(`${GEMINI_PATH} is missing, but gemini-extension.json requires it as the extension's context file.`);
    }
    return;
  }

  let expected;
  try {
    expected = await computeExpectedGemini(repoRoot);
  } catch (error) {
    addError(`Could not compute expected ${GEMINI_PATH} from skills/browse/SKILL.md: ${error.message}`);
    return;
  }

  const actual = normalizeNewlines(await fs.readFile(geminiPath, "utf8"));
  if (actual !== expected) {
    addError(`${GEMINI_PATH} is out of sync with skills/browse/SKILL.md. Run \`node scripts/sync-gemini.mjs\` to fix.`);
  }
}

function summarizeAndExit() {
  if (warnings.length > 0) {
    console.log("Warnings:");
    for (const warning of warnings) {
      console.log(`- ${warning}`);
    }
    console.log("");
  }

  if (errors.length > 0) {
    console.error("Validation failed:");
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }

  console.log("Validation passed.");
}

await main();
