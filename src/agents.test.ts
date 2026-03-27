import test from "node:test";
import assert from "node:assert/strict";

import {
  buildExtractionInput,
  buildRecallInput,
  buildValidationInput,
  extractionInstructionsText,
  recallInstructionsText,
  validationInstructionsText,
} from "./agents.js";

test("extraction prompt includes SaaS diligence heuristics", () => {
  assert.match(
    extractionInstructionsText,
    /exclude churners from the denominator/i,
  );
  assert.match(
    extractionInstructionsText,
    /strong upsell motion/i,
  );
  assert.match(
    extractionInstructionsText,
    /multi-year contract/i,
  );
  assert.match(
    extractionInstructionsText,
    /Create separate trend claims/i,
  );
});

test("recall prompt includes missed trend and framing guidance", () => {
  assert.match(
    recallInstructionsText,
    /missed trend claims/i,
  );
  assert.match(
    recallInstructionsText,
    /missed definition gaps/i,
  );
  assert.match(
    recallInstructionsText,
    /missed favorable framing/i,
  );
  assert.match(
    recallInstructionsText,
    /missed contract-quality claims/i,
  );
});

test("validation prompt allows faithful paraphrase and warns against false negatives", () => {
  assert.match(
    validationInstructionsText,
    /faithful paraphrase/i,
  );
  assert.match(
    validationInstructionsText,
    /majority versus all/i,
  );
  assert.match(
    validationInstructionsText,
    /numeric claims tied to tables/i,
  );
});

test("dynamic prompt inputs use labeled sections and delimiters", () => {
  const claim = {
    claim_id: "claim_001",
    metric_claimed: "Customers with multi-year contracts: 67%",
    management_definition: "",
    definition_assessment: "potentially_favorable" as const,
    verification_source: "contracts" as const,
    reference_quote: "67% of customers are on multi-year contracts (2 or 3 year terms)",
  };

  const extractionInput = buildExtractionInput("source text");
  const validationInput = buildValidationInput("source text", claim);
  const recallInput = buildRecallInput("source text", [claim]);

  assert.match(extractionInput, /<task>/);
  assert.match(extractionInput, /<success_criteria>/);
  assert.match(extractionInput, /<source_document>/);

  assert.match(validationInput, /<task>/);
  assert.match(validationInput, /<success_criteria>/);
  assert.match(validationInput, /<extracted_claim_json>/);

  assert.match(recallInput, /<task>/);
  assert.match(recallInput, /<success_criteria>/);
  assert.match(recallInput, /<already_found_claims_json>/);
});
