import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, readFile } from "node:fs/promises";

import {
  createRunDirectory,
  createRunTimestamp,
  renderArtifactTable,
  writeExtractedClaimsCsv,
  writeValidatedClaimsCsv,
} from "./output.js";

test("createRunTimestamp returns a filesystem-safe timestamp", () => {
  const timestamp = createRunTimestamp(new Date("2026-03-26T12:34:56.789Z"));
  assert.equal(timestamp, "2026-03-26T12-34-56-789Z");
});

test("writeExtractedClaimsCsv writes CSV with headers", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "cim-output-"));
  const runDir = await createRunDirectory(
    tempDir,
    "ep1_cim_customer_section.md",
    "2026-03-26T12-34-56-789Z",
  );

  const filePath = await writeExtractedClaimsCsv(runDir, [
    {
      claim_id: "claim_001",
      metric_claimed: "Active customers (EOP)",
      management_definition: "Customer generating contracted ARR.",
      definition_assessment: "standard",
      verification_source: "customer_revenue_schedule",
      reference_quote: "NordMetrics serves 52 active customers.",
    },
  ]);

  const csv = await readFile(filePath, "utf8");

  assert.match(csv, /^claim_id,metric_claimed,management_definition,/);
  assert.match(csv, /Active customers \(EOP\)/);
});

test("renderArtifactTable prints a readable table", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "cim-table-"));
  const runDir = await createRunDirectory(
    tempDir,
    "ep1_cim_customer_section.md",
    "2026-03-26T12-34-56-789Z",
  );

  await writeValidatedClaimsCsv(runDir, [
    {
      claim_id: "claim_001",
      metric_claimed: "No single customer > 8% of ARR",
      management_definition: "",
      definition_assessment: "not_stated",
      verification_source: "customer_revenue_schedule",
      reference_quote: "No single customer accounts for more than 8% of total ARR.",
      validation_status: "valid",
      validation_reason: "The statement appears directly in the source text.",
      validation_quote: "No single customer accounts for more than 8% of total ARR.",
    },
  ]);

  const table = await renderArtifactTable(runDir, "validated");

  assert.match(table, /metric_claimed/);
  assert.match(table, /validation_status/);
  assert.match(table, /valid/);
});
