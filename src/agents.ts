import { Agent, run } from "@openai/agents";
import { z } from "zod";

export const MODEL_NAME = "gpt-5.4-mini";
export const REASONING_EFFORT = "high" as const;

export const claimRowSchema = z.object({
  claim_id: z.string().trim().min(1),
  metric_claimed: z.string().trim().min(1),
  management_definition: z.string().trim(),
  definition_assessment: z.enum([
    "standard",
    "potentially_favorable",
    "not_stated",
  ]),
  verification_source: z.enum([
    "customer_revenue_schedule",
    "contracts",
    "both",
    "neither",
  ]),
  reference_quote: z.string().trim().min(1),
});

export const validatedClaimRowSchema = claimRowSchema.extend({
  validation_status: z.enum(["valid", "not_valid"]),
  validation_reason: z.string().trim().min(1),
  validation_quote: z.string().trim().min(1),
});

export const extractedClaimsSchema = z.object({
  claims: z.array(claimRowSchema),
});

export const additionalClaimsSchema = z.object({
  claims: z.array(claimRowSchema),
});

export type ClaimRow = z.infer<typeof claimRowSchema>;
export type ValidatedClaimRow = z.infer<typeof validatedClaimRowSchema>;
export type ExtractedClaims = z.infer<typeof extractedClaimsSchema>;
export type AdditionalClaims = z.infer<typeof additionalClaimsSchema>;

type AgentRunner = typeof run;

const sharedModelSettings = {
  reasoning: {
    effort: REASONING_EFFORT,
  },
};

const extractionHeuristics = [
  "Treat definition_assessment as potentially_favorable when management uses denominator exclusions, denominator reshaping, or definitions that omit churned customers or other unfavorable populations.",
  "Treat undefined but decision-relevant terms as potentially_favorable when they affect revenue quality, contract visibility, or customer durability. Example: a multi-year contract claim with no operational definition.",
  "Treat favorable causal narratives as potentially_favorable when management gives a positive explanation without the decomposition needed to verify it. Example: NRR attributed to strong upsell motion without showing whether the expansion is broad-based or concentrated.",
  "Treat contract-quality claims as potentially_favorable when they may hide weak renewal mechanics, termination rights, or non-standard definitions.",
  "Prefer exact scope. If the source says majority, do not widen the claim to all.",
  "Create separate trend claims when a multi-year table shows a meaningful direction relevant to diligence. Example: NRR improving from 114.2% to 118.6% to 121.4% should be its own claim.",
  "Flag GRR definitions that exclude churners from the denominator as potentially_favorable.",
  "Flag multi-year contract claims as potentially_favorable when no qualifying definition is provided.",
];

export const extractionInstructionsText = [
  "You read a CIM customer section and extract only investor-relevant management claims.",
  "Focus on claims that matter for valuation, revenue quality, customer concentration, retention, contract visibility, pricing power, switching costs, churn, and customer risk.",
  "Do not summarize everything. Ignore generic background statements unless they support a substantive revenue or customer claim.",
  "Return one row per distinct claim.",
  "Use the management_definition field for any explicit or implicit definition that management gives for the claim. If no definition is given, return an empty string.",
  "Use definition_assessment as follows: standard for ordinary and balanced definitions, potentially_favorable for management-friendly framing or decision-relevant definition gaps, and not_stated only when no definition is given and the absence is not itself a favorable signal.",
  ...extractionHeuristics,
  "Set verification_source based on whether the claim could be checked from a customer revenue schedule, contracts, both, or neither.",
  "reference_quote must be a short supporting quote from the document, no more than 2 sentences.",
  "Do not invent claims, definitions, or quotes.",
].join(" ");

export const validationInstructionsText = [
  "You validate whether one extracted claim is actually supported by the original CIM customer section.",
  "You must check the original source text only.",
  "You will receive exactly one extracted claim row.",
  "Return exactly one validated claim row.",
  "Preserve the input claim_id and the original claim fields exactly as given.",
  "Mark validation_status as valid when the extracted claim is a faithful paraphrase or fair restatement of the source, even if the wording is not exact.",
  "Mark validation_status as not_valid only when the extraction overstates, broadens, changes scope, or is unsupported.",
  "Be careful with qualifiers. Majority versus all matters, and a fair claim should stay valid if it preserves the qualifier from the source.",
  "Be careful with numeric claims tied to tables. A table row can fully support a claim even if the wording is compressed.",
  "validation_reason must be brief and concrete.",
  "validation_quote must be a short quote from the source text, no more than 2 sentences.",
  "Do not change the claim_id.",
].join(" ");

export const recallInstructionsText = [
  "You review the full CIM customer section to find investor-relevant claims that were missed by a prior extraction pass.",
  "You will receive the full source text and the claims already found.",
  "Exclude those existing claims semantically, not only by exact wording.",
  "Only return materially distinct missing claims.",
  "Search specifically for missed trend claims, missed definition gaps, missed favorable framing, and missed contract-quality claims.",
  "Use the same output rules and the same SaaS diligence heuristics as the extraction task.",
  ...extractionHeuristics,
  "reference_quote must be a short supporting quote from the document, no more than 2 sentences.",
  "Do not invent claims, definitions, or quotes.",
].join(" ");

const extractionAgent = new Agent({
  name: "claim-extractor",
  model: MODEL_NAME,
  modelSettings: sharedModelSettings,
  outputType: extractedClaimsSchema,
  instructions: extractionInstructionsText,
});

const validationAgent = new Agent({
  name: "claim-validator",
  model: MODEL_NAME,
  modelSettings: sharedModelSettings,
  outputType: validatedClaimRowSchema,
  instructions: validationInstructionsText,
});

const recallAgent = new Agent({
  name: "additional-claim-finder",
  model: MODEL_NAME,
  modelSettings: sharedModelSettings,
  outputType: additionalClaimsSchema,
  instructions: recallInstructionsText,
});

export function buildExtractionInput(cimText: string) {
  return [
    "<task>",
    "Extract investor-relevant management claims from this CIM customer section.",
    "</task>",
    "",
    "<success_criteria>",
    "- Capture substantive claims, not generic background.",
    "- Surface definition gaps when the undefined term is decision-relevant.",
    "- Create separate trend claims when a multi-year table shows a meaningful direction relevant to diligence.",
    "- Keep reference_quote short and directly supportive.",
    "</success_criteria>",
    "",
    "<source_document>",
    cimText,
    "</source_document>",
  ].join("\n");
}

export function buildValidationInput(cimText: string, extractedClaim: ClaimRow) {
  return [
    "<task>",
    "Validate this extracted claim against the original CIM customer section.",
    "</task>",
    "",
    "<success_criteria>",
    "- Treat a faithful paraphrase as valid.",
    "- Mark not_valid only when the claim overstates, broadens, changes scope, or is unsupported.",
    "- Preserve qualifiers such as majority, approximately, and top-10 exactly as they matter in the source.",
    "- A numeric claim can be validated by a table row.",
    "</success_criteria>",
    "",
    "<source_document>",
    cimText,
    "</source_document>",
    "",
    "<extracted_claim_json>",
    JSON.stringify(extractedClaim, null, 2),
    "</extracted_claim_json>",
  ].join("\n");
}

export function buildRecallInput(cimText: string, extractedClaims: ClaimRow[]) {
  return [
    "<task>",
    "Find materially distinct investor-relevant claims that were missed in the first extraction pass.",
    "</task>",
    "",
    "<success_criteria>",
    "- Exclude claims that are already listed, even if the wording differs.",
    "- Search specifically for missed trend claims, missed definition gaps, missed favorable framing, and missed contract-quality claims.",
    "- Use the same SaaS diligence skepticism as the extractor.",
    "- Keep reference_quote short and directly supportive.",
    "</success_criteria>",
    "",
    "<source_document>",
    cimText,
    "</source_document>",
    "",
    "<already_found_claims_json>",
    JSON.stringify(extractedClaims, null, 2),
    "</already_found_claims_json>",
  ].join("\n");
}

export async function extractClaims(
  cimText: string,
  runAgent: AgentRunner = run,
): Promise<ExtractedClaims> {
  const result = await runAgent(extractionAgent, buildExtractionInput(cimText));
  const parsed = extractedClaimsSchema.parse(result.finalOutput);
  return {
    claims: assignClaimIds(parsed.claims),
  };
}

export async function validateClaim(
  cimText: string,
  extractedClaim: ClaimRow,
  runAgent: AgentRunner = run,
): Promise<ValidatedClaimRow> {
  const result = await runAgent(validationAgent, buildValidationInput(cimText, extractedClaim));
  const parsed = validatedClaimRowSchema.parse(result.finalOutput);

  if (parsed.claim_id !== extractedClaim.claim_id) {
    throw new Error(
      `Validation claim_id mismatch. Expected ${extractedClaim.claim_id}, got ${parsed.claim_id}.`,
    );
  }

  return parsed;
}

export async function findAdditionalClaims(
  cimText: string,
  extractedClaims: ClaimRow[],
  runAgent: AgentRunner = run,
): Promise<AdditionalClaims> {
  const result = await runAgent(
    recallAgent,
    buildRecallInput(cimText, extractedClaims),
  );

  const parsed = additionalClaimsSchema.parse(result.finalOutput);
  return {
    claims: assignClaimIds(parsed.claims, extractedClaims.length + 1),
  };
}

function assignClaimIds(
  claims: Omit<ClaimRow, "claim_id">[] | ClaimRow[],
  startAt = 1,
) {
  return claims.map((claim, index) => ({
    ...claim,
    claim_id: `claim_${String(startAt + index).padStart(3, "0")}`,
  }));
}
