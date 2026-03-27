import { access, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

import { renderArtifactTable, type ArtifactName } from "./output.js";
import { runAnalyzeWorkflow } from "./workflow.js";

const defaultDocsDirName = "dd_docs";
const defaultCimFileName = "ep1_cim_customer_section.md";
const supportedExtensions = new Set([".txt", ".md"]);
const artifactNames = new Set<ArtifactName>([
  "extracted",
  "additional",
  "merged",
  "validated",
]);

type AnalyzeOptions = {
  docsDir?: string;
  cimFile?: string;
};

type ViewOptions = {
  runDir?: string;
  artifact?: string;
};

type Command =
  | { name: "analyze"; options: AnalyzeOptions }
  | { name: "view"; options: ViewOptions };

export async function main(argv = process.argv.slice(2)) {
  await loadProjectEnv();
  const command = parseCommand(argv);

  if (command.name === "analyze") {
    await handleAnalyzeCommand(command.options);
    return;
  }

  await handleViewCommand(command.options);
}

export function parseCommand(argv: string[]): Command {
  const [firstArg] = argv;

  if (firstArg === "view") {
    return {
      name: "view",
      options: parseViewOptions(argv.slice(1)),
    };
  }

  if (firstArg === "analyze") {
    return {
      name: "analyze",
      options: parseAnalyzeOptions(argv.slice(1)),
    };
  }

  if (firstArg === undefined || firstArg.startsWith("--")) {
    return {
      name: "analyze",
      options: parseAnalyzeOptions(argv),
    };
  }

  throw new Error(`Unknown command: ${firstArg}`);
}

export function resolveAnalyzeConfig(options: AnalyzeOptions, cwd = process.cwd()) {
  const docsDir = path.resolve(cwd, options.docsDir ?? defaultDocsDirName);
  const cimFile = options.cimFile ?? defaultCimFileName;
  const outputRoot = path.resolve(cwd, "output");

  return {
    docsDir,
    cimFile,
    outputRoot,
  };
}

async function handleAnalyzeCommand(options: AnalyzeOptions) {
  const config = resolveAnalyzeConfig(options);

  await ensureOpenAiKey();
  await ensureDirectoryExists(config.docsDir);
  await ensureSupportedExtension(config.cimFile);
  await ensureFileExists(path.join(config.docsDir, config.cimFile));

  console.log(`Using docs directory: ${config.docsDir}`);
  console.log(`Using CIM file: ${config.cimFile}`);

  const result = await runAnalyzeWorkflow(config);

  console.log(`Run saved to: ${result.runDir}`);
  console.log(`Extracted claims: ${result.extracted.claims.length}`);
  console.log(`Additional claims: ${result.additional.claims.length}`);
  console.log(`Merged claims: ${result.merged.claims.length}`);
  console.log(`Validated claims: ${result.validated.claims.length}`);
}

async function handleViewCommand(options: ViewOptions) {
  const runDir = options.runDir;
  const artifact = options.artifact;

  if (!runDir) {
    throw new Error("Missing --run-dir for view command.");
  }

  if (!artifact) {
    throw new Error("Missing --artifact for view command.");
  }

  if (!artifactNames.has(artifact as ArtifactName)) {
    throw new Error(
      `Invalid --artifact value: ${artifact}. Expected extracted, additional, merged, or validated.`,
    );
  }

  const resolvedRunDir = path.resolve(process.cwd(), runDir);
  await ensureDirectoryExists(resolvedRunDir);

  const table = await renderArtifactTable(resolvedRunDir, artifact as ArtifactName);
  console.log(table);
}

function parseAnalyzeOptions(args: string[]) {
  return {
    docsDir: readFlag(args, "--docs-dir"),
    cimFile: readFlag(args, "--cim-file"),
  };
}

function parseViewOptions(args: string[]) {
  return {
    runDir: readFlag(args, "--run-dir"),
    artifact: readFlag(args, "--artifact"),
  };
}

function readFlag(args: string[], name: string) {
  const index = args.indexOf(name);

  if (index === -1) {
    return undefined;
  }

  const value = args[index + 1];

  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${name}.`);
  }

  return value;
}

async function ensureOpenAiKey() {
  if (process.env.OPENAI_API_KEY) {
    return;
  }

  throw new Error("OPENAI_API_KEY is not set.");
}

async function loadProjectEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  let fileContents = "";

  try {
    fileContents = await readFile(envPath, "utf8");
  } catch {
    return;
  }

  for (const line of fileContents.split(/\r?\n/)) {
    const trimmedLine = line.trim();

    if (trimmedLine === "" || trimmedLine.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmedLine.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmedLine.slice(0, separatorIndex).trim();
    const rawValue = trimmedLine.slice(separatorIndex + 1).trim();

    if (key === "" || process.env[key]) {
      continue;
    }

    process.env[key] = stripWrappingQuotes(rawValue);
  }
}

function stripWrappingQuotes(value: string) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
}

async function ensureDirectoryExists(directoryPath: string) {
  try {
    await access(directoryPath);
  } catch {
    throw new Error(`Directory does not exist or is not readable: ${directoryPath}`);
  }
}

async function ensureFileExists(filePath: string) {
  try {
    await access(filePath);
  } catch {
    throw new Error(`File does not exist or is not readable: ${filePath}`);
  }
}

async function ensureSupportedExtension(fileName: string) {
  const extension = path.extname(fileName).toLowerCase();

  if (supportedExtensions.has(extension)) {
    return;
  }

  throw new Error(
    `Unsupported file type: ${fileName}. Supported extensions are .txt and .md.`,
  );
}

if (process.argv[1]) {
  const entrypointUrl = pathToFileURL(process.argv[1]).href;

  if (import.meta.url === entrypointUrl) {
    main().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(message);
      process.exitCode = 1;
    });
  }
}
