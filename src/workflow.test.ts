import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";

import { runAnalyzeWorkflow } from "./workflow.js";

test("runAnalyzeWorkflow writes all expected artifacts", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "cim-workflow-"));
  const docsDir = path.join(tempDir, "dd_docs");
  const outputRoot = path.join(tempDir, "output");

  await mkdir(docsDir, { recursive: true });
  await writeFile(
    path.join(docsDir, "ep1_cim_customer_section.md"),
    "# Customer section\nManagement says ARR is sticky.\n",
    "utf8",
  );

  const result = await runAnalyzeWorkflow(
    {
      docsDir,
      cimFile: "ep1_cim_customer_section.md",
      outputRoot,
    },
    {
      now: () => new Date("2026-03-26T12:34:56.789Z"),
      runExtractClaims: async () => ({
        claims: [
          {
            claim_id: "claim_001",
            metric_claimed: "Gross Revenue Retention",
            management_definition: "Retained ARR excluding expansion revenue.",
            definition_assessment: "potentially_favorable",
            verification_source: "customer_revenue_schedule",
            reference_quote: "Gross Revenue Retention is defined by management...",
          },
        ],
      }),
      runValidateClaim: async (_text, claim) => ({
        ...claim,
        validation_status: "valid" as const,
        validation_reason: "The claim is present in the document.",
        validation_quote: claim.reference_quote,
      }),
      runFindAdditionalClaims: async () => ({
        claims: [
          {
            claim_id: "claim_002",
            metric_claimed: "Annualised churn rate below 5%",
            management_definition: "",
            definition_assessment: "not_stated",
            verification_source: "neither",
            reference_quote: "Management indicates that the annualised churn rate has been consistently below 5%.",
          },
        ],
      }),
    },
  );

  const extractedCsv = await readFile(
    path.join(result.runDir, "01_extracted_claims.csv"),
    "utf8",
  );
  const validatedCsv = await readFile(
    path.join(result.runDir, "04_claim_validation.csv"),
    "utf8",
  );
  const additionalCsv = await readFile(
    path.join(result.runDir, "02_additional_claims.csv"),
    "utf8",
  );
  const mergedCsv = await readFile(
    path.join(result.runDir, "03_merged_claims.csv"),
    "utf8",
  );
  const manifest = JSON.parse(
    await readFile(path.join(result.runDir, "run_manifest.json"), "utf8"),
  ) as { cimFile: string; timestamp: string; model: string };

  assert.match(extractedCsv, /Gross Revenue Retention/);
  assert.match(mergedCsv, /Gross Revenue Retention/);
  assert.match(mergedCsv, /Annualised churn rate below 5%/);
  assert.match(validatedCsv, /validation_status/);
  assert.match(validatedCsv, /Annualised churn rate below 5%/);
  assert.match(additionalCsv, /Annualised churn rate below 5%/);
  assert.equal(manifest.cimFile, "ep1_cim_customer_section.md");
  assert.equal(manifest.timestamp, "2026-03-26T12-34-56-789Z");
  assert.equal(manifest.model, "gpt-5.4-mini");
  assert.equal(result.merged.claims.length, 2);
  assert.equal(result.validated.claims.length, 2);
  assert.equal(result.validated.claims[1]?.claim_id, "claim_002");
});

test("runAnalyzeWorkflow fails when validation claim_id does not match extraction claim_id", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "cim-workflow-error-"));
  const docsDir = path.join(tempDir, "dd_docs");
  const outputRoot = path.join(tempDir, "output");

  await mkdir(docsDir, { recursive: true });
  await writeFile(
    path.join(docsDir, "ep1_cim_customer_section.md"),
    "# Customer section\nManagement says ARR is sticky.\n",
    "utf8",
  );

  await assert.rejects(
    runAnalyzeWorkflow(
      {
        docsDir,
        cimFile: "ep1_cim_customer_section.md",
        outputRoot,
      },
      {
        runExtractClaims: async () => ({
          claims: [
            {
              claim_id: "claim_001",
              metric_claimed: "Gross Revenue Retention",
              management_definition: "",
              definition_assessment: "not_stated",
              verification_source: "neither",
              reference_quote: "Gross Revenue Retention is defined by management.",
            },
          ],
        }),
        runValidateClaim: async (text, claim) => ({
          ...claim,
          claim_id: "claim_999",
          validation_status: "not_valid",
          validation_reason: text.length > 0 ? "Wrong claim id returned." : "missing",
          validation_quote: claim.reference_quote,
        }),
      },
    ),
    /Validation claim_id mismatch/,
  );
});

test("runAnalyzeWorkflow validates additional claims after recall", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "cim-workflow-recall-"));
  const docsDir = path.join(tempDir, "dd_docs");
  const outputRoot = path.join(tempDir, "output");
  const validatedClaimIds: string[] = [];

  await mkdir(docsDir, { recursive: true });
  await writeFile(
    path.join(docsDir, "ep1_cim_customer_section.md"),
    "# Customer section\nManagement says ARR is sticky.\n",
    "utf8",
  );

  const result = await runAnalyzeWorkflow(
    {
      docsDir,
      cimFile: "ep1_cim_customer_section.md",
      outputRoot,
    },
    {
      runExtractClaims: async () => ({
        claims: [
          {
            claim_id: "claim_001",
            metric_claimed: "Gross Revenue Retention",
            management_definition: "",
            definition_assessment: "not_stated",
            verification_source: "customer_revenue_schedule",
            reference_quote: "Gross Revenue Retention is defined by management.",
          },
        ],
      }),
      runFindAdditionalClaims: async () => ({
        claims: [
          {
            claim_id: "claim_002",
            metric_claimed: "Annualised churn rate below 5%",
            management_definition: "",
            definition_assessment: "not_stated",
            verification_source: "neither",
            reference_quote: "Management indicates that the annualised churn rate has been consistently below 5%.",
          },
        ],
      }),
      runValidateClaim: async (_text, claim) => {
        validatedClaimIds.push(claim.claim_id);
        return {
          ...claim,
          validation_status: "valid",
          validation_reason: "Claim is present in source.",
          validation_quote: claim.reference_quote,
        };
      },
    },
  );

  assert.deepEqual(validatedClaimIds, ["claim_001", "claim_002"]);
  assert.equal(result.validated.claims.length, 2);
});
