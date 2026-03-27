import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ClaimRow, ValidatedClaimRow } from "./agents.js";

export type ArtifactName = "extracted" | "additional" | "merged" | "validated";

export const artifactFileNames: Record<ArtifactName, string> = {
  extracted: "01_extracted_claims.csv",
  additional: "02_additional_claims.csv",
  merged: "03_merged_claims.csv",
  validated: "04_claim_validation.csv",
};

const extractedColumns = [
  "claim_id",
  "metric_claimed",
  "management_definition",
  "definition_assessment",
  "verification_source",
  "reference_quote",
] as const;

const validatedColumns = [
  ...extractedColumns,
  "validation_status",
  "validation_reason",
  "validation_quote",
] as const;

type CsvRow = Record<string, string>;

export type RunManifest = {
  timestamp: string;
  docsDir: string;
  cimFile: string;
  cimPath: string;
  model: string;
  reasoningEffort: string;
  artifacts: Record<ArtifactName, string>;
};

export function createRunTimestamp(date: Date) {
  return date.toISOString().replace(/:/g, "-").replace(/\./g, "-");
}

export function getRunDirectory(outputRoot: string, cimFileName: string, timestamp: string) {
  const cimStem = path.parse(cimFileName).name;
  return path.join(outputRoot, cimStem, timestamp);
}

export async function createRunDirectory(
  outputRoot: string,
  cimFileName: string,
  timestamp: string,
) {
  const runDir = getRunDirectory(outputRoot, cimFileName, timestamp);
  await mkdir(runDir, { recursive: true });
  return runDir;
}

export async function writeExtractedClaimsCsv(runDir: string, rows: ClaimRow[]) {
  const filePath = path.join(runDir, artifactFileNames.extracted);
  await writeCsv(filePath, extractedColumns, rows);
  return filePath;
}

export async function writeValidatedClaimsCsv(runDir: string, rows: ValidatedClaimRow[]) {
  const filePath = path.join(runDir, artifactFileNames.validated);
  await writeCsv(filePath, validatedColumns, rows);
  return filePath;
}

export async function writeAdditionalClaimsCsv(runDir: string, rows: ClaimRow[]) {
  const filePath = path.join(runDir, artifactFileNames.additional);
  await writeCsv(filePath, extractedColumns, rows);
  return filePath;
}

export async function writeMergedClaimsCsv(runDir: string, rows: ClaimRow[]) {
  const filePath = path.join(runDir, artifactFileNames.merged);
  await writeCsv(filePath, extractedColumns, rows);
  return filePath;
}

export async function writeRunManifest(runDir: string, manifest: RunManifest) {
  const filePath = path.join(runDir, "run_manifest.json");
  const json = `${JSON.stringify(manifest, null, 2)}\n`;
  await writeFile(filePath, json, "utf8");
  return filePath;
}

export async function renderArtifactTable(runDir: string, artifact: ArtifactName) {
  const fileName = artifactFileNames[artifact];
  const filePath = path.join(runDir, fileName);
  const csv = await readFile(filePath, "utf8");
  const rows = parseCsv(csv);

  if (rows.length === 0) {
    return `${artifact} artifact is empty.`;
  }

  return renderTable(rows);
}

async function writeCsv(
  filePath: string,
  columns: readonly string[],
  rows: Array<Record<string, string>>,
) {
  const lines = [columns.join(",")];

  for (const row of rows) {
    const values = columns.map((column) => escapeCsv(row[column] ?? ""));
    lines.push(values.join(","));
  }

  await writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
}

function escapeCsv(value: string) {
  const normalized = normalizeCell(value);
  const escaped = normalized.replace(/"/g, '""');

  if (escaped.includes(",") || escaped.includes('"')) {
    return `"${escaped}"`;
  }

  return escaped;
}

function normalizeCell(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function parseCsv(csv: string) {
  const rows = splitCsvRows(csv);

  if (rows.length === 0) {
    return [] as CsvRow[];
  }

  const headerRow = rows[0];

  if (!headerRow) {
    return [] as CsvRow[];
  }

  const headers = splitCsvLine(headerRow);
  const parsedRows: CsvRow[] = [];

  for (const row of rows.slice(1)) {
    if (row.trim() === "") {
      continue;
    }

    const values = splitCsvLine(row);
    const parsedRow: CsvRow = {};

    for (const [index, header] of headers.entries()) {
      parsedRow[header] = values[index] ?? "";
    }

    parsedRows.push(parsedRow);
  }

  return parsedRows;
}

function splitCsvRows(csv: string) {
  const rows: string[] = [];
  let current = "";
  let insideQuotes = false;

  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    const nextChar = csv[index + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        current += '"';
        index += 1;
        continue;
      }

      insideQuotes = !insideQuotes;
      continue;
    }

    if (char === "\n" && !insideQuotes) {
      rows.push(current);
      current = "";
      continue;
    }

    if (char === "\r") {
      continue;
    }

    current += char;
  }

  if (current !== "") {
    rows.push(current);
  }

  return rows;
}

function splitCsvLine(line: string) {
  const values: string[] = [];
  let current = "";
  let insideQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const nextChar = line[index + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        current += '"';
        index += 1;
        continue;
      }

      insideQuotes = !insideQuotes;
      continue;
    }

    if (char === "," && !insideQuotes) {
      values.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  values.push(current);
  return values;
}

function renderTable(rows: CsvRow[]) {
  const firstRow = rows[0];

  if (!firstRow) {
    return "";
  }

  const headers = Object.keys(firstRow);
  const maxWidth = 36;

  const widths = headers.map((header) => {
    let width = header.length;

    for (const row of rows) {
      const cell = truncateCell(row[header] ?? "", maxWidth);
      width = Math.max(width, cell.length);
    }

    return Math.min(width, maxWidth);
  });

  const separator = widths.map((width) => "-".repeat(width)).join("-+-");
  const headerRow = headers
    .map((header, index) => {
      const width = widths[index] ?? maxWidth;
      return padCell(header, width);
    })
    .join(" | ");

  const bodyRows = rows.map((row) =>
    headers
      .map((header, index) => {
        const width = widths[index] ?? maxWidth;
        const cell = truncateCell(row[header] ?? "", width);
        return padCell(cell, width);
      })
      .join(" | "),
  );

  return [headerRow, separator, ...bodyRows].join("\n");
}

function truncateCell(value: string, width: number) {
  const normalized = normalizeCell(value);

  if (normalized.length <= width) {
    return normalized;
  }

  if (width <= 1) {
    return normalized.slice(0, width);
  }

  return `${normalized.slice(0, width - 1)}…`;
}

function padCell(value: string, width: number) {
  return value.padEnd(width, " ");
}
