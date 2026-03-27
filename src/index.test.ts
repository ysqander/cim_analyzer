import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import { parseCommand, resolveAnalyzeConfig } from "./index.js";

test("parseCommand defaults to analyze when no command is provided", () => {
  const command = parseCommand([]);

  assert.equal(command.name, "analyze");
  assert.deepEqual(command.options, {
    docsDir: undefined,
    cimFile: undefined,
  });
});

test("parseCommand handles analyze overrides", () => {
  const command = parseCommand([
    "analyze",
    "--docs-dir",
    "custom_docs",
    "--cim-file",
    "other.md",
  ]);

  assert.equal(command.name, "analyze");
  assert.deepEqual(command.options, {
    docsDir: "custom_docs",
    cimFile: "other.md",
  });
});

test("parseCommand handles view command", () => {
  const command = parseCommand([
    "view",
    "--run-dir",
    "output/example/2026-01-01T00-00-00-000Z",
    "--artifact",
    "merged",
  ]);

  assert.equal(command.name, "view");
  assert.deepEqual(command.options, {
    runDir: "output/example/2026-01-01T00-00-00-000Z",
    artifact: "merged",
  });
});

test("resolveAnalyzeConfig uses dd_docs and default CIM file", () => {
  const config = resolveAnalyzeConfig({}, "/repo");

  assert.equal(config.docsDir, path.join("/repo", "dd_docs"));
  assert.equal(config.cimFile, "ep1_cim_customer_section.md");
  assert.equal(config.outputRoot, path.join("/repo", "output"));
});

test("resolveAnalyzeConfig supports overriding only cimFile", () => {
  const config = resolveAnalyzeConfig(
    { cimFile: "alternate.md" },
    "/repo",
  );

  assert.equal(config.docsDir, path.join("/repo", "dd_docs"));
  assert.equal(config.cimFile, "alternate.md");
});
