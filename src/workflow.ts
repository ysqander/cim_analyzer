import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  MODEL_NAME,
  REASONING_EFFORT,
  extractClaims,
  findAdditionalClaims,
  validateClaim,
  type AdditionalClaims,
  type ExtractedClaims,
  type ValidatedClaimRow,
} from "./agents.js";
import {
  artifactFileNames,
  createRunDirectory,
  createRunTimestamp,
  writeAdditionalClaimsCsv,
  writeExtractedClaimsCsv,
  writeMergedClaimsCsv,
  writeRunManifest,
  writeValidatedClaimsCsv,
} from "./output.js";

export type AnalyzeConfig = {
  docsDir: string;
  cimFile: string;
  outputRoot: string;
};

type WorkflowDependencies = {
  now?: () => Date;
  runExtractClaims?: typeof extractClaims;
  runValidateClaim?: typeof validateClaim;
  runFindAdditionalClaims?: typeof findAdditionalClaims;
};

type ValidatedClaims = {
  claims: ValidatedClaimRow[];
};

export type AnalyzeResult = {
  runDir: string;
  timestamp: string;
  cimPath: string;
  extracted: ExtractedClaims;
  additional: AdditionalClaims;
  merged: ExtractedClaims;
  validated: ValidatedClaims;
};

export async function runAnalyzeWorkflow(
  config: AnalyzeConfig,
  dependencies: WorkflowDependencies = {},
): Promise<AnalyzeResult> {
  const now = dependencies.now ?? (() => new Date());
  const runExtractClaims = dependencies.runExtractClaims ?? extractClaims;
  const runValidateClaim = dependencies.runValidateClaim ?? validateClaim;
  const runFindAdditionalClaims =
    dependencies.runFindAdditionalClaims ?? findAdditionalClaims;

  const cimPath = path.join(config.docsDir, config.cimFile);
  const cimText = await readFile(cimPath, "utf8");
  const timestamp = createRunTimestamp(now());

  console.log("Step 1/5: extracting initial claims...");
  const extracted = await runExtractClaims(cimText);
  console.log(`Initial extraction complete: ${extracted.claims.length} claims.`);

  console.log("Step 2/5: searching for additional claims...");
  const additional = await runFindAdditionalClaims(cimText, extracted.claims);
  console.log(`Recall complete: ${additional.claims.length} additional claims.`);

  const masterClaims = mergeClaims(extracted.claims, additional.claims);
  const merged = { claims: masterClaims };

  console.log(`Step 3/5: merged claims ready: ${merged.claims.length} total claims.`);
  console.log("Step 4/5: validating merged claims one by one...");
  const validated = await validateExtractedClaims(cimText, masterClaims, runValidateClaim);
  console.log(`Validation complete: ${validated.claims.length} claims validated.`);

  console.log("Step 5/5: writing artifacts...");
  const runDir = await createRunDirectory(
    config.outputRoot,
    config.cimFile,
    timestamp,
  );

  await writeExtractedClaimsCsv(runDir, extracted.claims);
  await writeAdditionalClaimsCsv(runDir, additional.claims);
  await writeMergedClaimsCsv(runDir, merged.claims);
  await writeValidatedClaimsCsv(runDir, validated.claims);
  await writeRunManifest(runDir, {
    timestamp,
    docsDir: config.docsDir,
    cimFile: config.cimFile,
    cimPath,
    model: MODEL_NAME,
    reasoningEffort: REASONING_EFFORT,
    artifacts: artifactFileNames,
  });

  return {
    runDir,
    timestamp,
    cimPath,
    extracted,
    additional,
    merged,
    validated,
  };
}

async function validateExtractedClaims(
  cimText: string,
  extractedClaims: ExtractedClaims["claims"],
  runValidateClaim: typeof validateClaim,
): Promise<ValidatedClaims> {
  const validatedClaims: ValidatedClaimRow[] = [];
  const totalClaims = extractedClaims.length;

  for (const [index, extractedClaim] of extractedClaims.entries()) {
    console.log(
      `Validating claim ${index + 1}/${totalClaims}: ${extractedClaim.claim_id}`,
    );

    const validatedClaim = await runValidateClaim(cimText, extractedClaim);

    if (validatedClaim.claim_id !== extractedClaim.claim_id) {
      throw new Error(
        `Validation claim_id mismatch. Expected ${extractedClaim.claim_id}, got ${validatedClaim.claim_id}.`,
      );
    }

    validatedClaims.push(validatedClaim);
  }

  return {
    claims: validatedClaims,
  };
}

function mergeClaims(
  extractedClaims: ExtractedClaims["claims"],
  additionalClaims: AdditionalClaims["claims"],
) {
  return [...extractedClaims, ...additionalClaims];
}
