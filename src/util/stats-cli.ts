import {reactionTimeUpperBoundMs} from "../stats/response-window.ts";
import {mobilitySpeed, rhythmBlocks} from "../domain/forced-rhythm.ts";
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {},
};

import fs from "node:fs";
import path from "node:path";

import {parseImportedJson} from "./import-json";
import { TrialResult, isFeedback } from "../config/domain";

import { ReactionTimeStats } from "../stats/ReactionTimeStats.node.ts";

// --------- Types for output rows ----------
type CsvRow = {
  userKey: string;
  firstName: string;
  lastName: string;
  gender: string;
  age: number;

  testId: number;
  date: string;
  testMode: string;
  testType: string;
  exposureTime?: number;
  exposureDelayMin?: number;
  exposureDelayMax?: number;
  stimulusSize: number;
  stimulusCount?: number;

  // counts
  rtCount: number;
  rhythmMobility?: number;
  rhythmStrength?: number;

  // stats
  mean: number;
  stdev: number;
  cv: number;
  mode: number | null;
  entropyBits: number;

  // Loskutova
  functionalLevel: number | null;
  reactionStability: number | null;
  functionalCapabilities: number | null;
};

// --------- CSV helpers ----------
function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  // Quote if it contains comma, quote, or newline
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsvLine(headers: string[], row: Record<string, unknown>): string {
  return headers.map((h) => csvEscape(row[h])).join(",");
}

// --------- CLI class ----------
export class ReactionStatsCli {
  static runFromArgv(argv: string[]) {
    console.warn(
      'DEPRECATED: the statistics CLI is retained only for one-off analysis and is not maintained as browser-equivalent reporting.',
    );
    const fileArg = argv[2];
    const outputArg = argv[3]; // Optional output file

    if (!fileArg) {
      console.error("Usage: npm run stats -- <path-to-json> [output.csv]");
      console.error("   or: npx tsx src/util/stats-cli.ts <path-to-json> [output.csv]");
      console.error("");
      console.error("If output file is not specified, CSV is written to stdout");
      process.exit(2);
    }

    const fullPath = path.resolve(process.cwd(), fileArg);

    if (!fs.existsSync(fullPath)) {
      console.error(`Error: File not found: ${fullPath}`);
      process.exit(2);
    }

    const rawText = fs.readFileSync(fullPath, "utf-8");

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawText);
    } catch {
      console.error("Invalid JSON file (failed to parse).");
      process.exit(2);
    }

    const parsed = parseImportedJson(rawJson);
    if (parsed._tag === 'Failure') {
      console.error(`Invalid import at ${parsed.error.path}: expected ${parsed.error.expected}.`);
      process.exitCode = 2;
      return;
    }
    const imported = parsed.value;

    const rows: CsvRow[] = [];

    for (const block of imported) {
      const u = block.user;

      for (const t of block.tests) {
        const trialResults: readonly TrialResult[] = t.trials;

        // Use existing calculator
        const stats = new ReactionTimeStats([...trialResults], reactionTimeUpperBoundMs(t.testSettings), 100, undefined);

        const ts = t.testSettings;
        const exposureDelay = ts.protocolMode === "optimal" && Array.isArray(ts.exposureDelay)
          ? ts.exposureDelay
          : [Number.NaN, Number.NaN];

        const exposureDelayMin = Number(exposureDelay[0]);
        const exposureDelayMax = Number(exposureDelay[1]);

        // Loskutova values (public methods already exist)
        const functionalLevel = stats.calculateFunctionalLevel();
        const reactionStability = stats.calculateReactionStability();
        const functionalCapabilities = stats.calculateFunctionalCapabilities();

        // modeVal can be null in your class
        const mode = stats.modeVal ?? null;

        const row: CsvRow = {
          userKey: `${u.firstName}|${u.lastName}`,
          firstName: u.firstName,
          lastName: u.lastName,
          gender: String(u.gender),
          age: u.age,

          testId: t.sourceId ?? 0,
          date: t.date,
          testMode: t.testSettings.testMode,
          testType: t.testSettings.testType,
          exposureTime: !isFeedback(ts) ? ts.exposureTime : undefined,
          exposureDelayMin,
          exposureDelayMax,
          stimulusSize: t.testSettings.stimulusSize,
          stimulusCount: ts.protocolMode === "forced-rhythm" ? trialResults.length
            : "stimulusCount" in ts ? ts.stimulusCount : undefined,
          rhythmMobility: ts.protocolMode === "forced-rhythm" ? mobilitySpeed(rhythmBlocks(trialResults)) : undefined,
          rhythmStrength: ts.protocolMode === "forced-rhythm" ? stats.errorPercentage : undefined,
          rtCount: stats.count,

          mean: stats.meanVal,
          stdev: stats.stdevVal,
          cv: stats.cvVal,
          mode,
          entropyBits: stats.entropyVal,

          functionalLevel,
          reactionStability,
          functionalCapabilities,
        };

        rows.push(row);
      }
    }

    // Print CSV to stdout (Excel-friendly)
    const headers: Array<keyof CsvRow> = [
      "userKey",
      "firstName",
      "lastName",
      "gender",
      "age",
      "testId",
      "date",
      "testMode",
      "testType",
      "exposureTime",
      "exposureDelayMin",
      "exposureDelayMax",
      "stimulusSize",
      "stimulusCount",
      "rtCount",
      "rhythmMobility",
      "rhythmStrength",
      "mean",
      "stdev",
      "cv",
      "mode",
      "entropyBits",
      "functionalLevel",
      "reactionStability",
      "functionalCapabilities",
    ];

    // Build CSV content
    let csvContent = "\uFEFF"; // UTF-8 BOM for Excel compatibility
    csvContent += headers.join(",") + "\n";
    for (const r of rows) {
      csvContent += toCsvLine(headers as string[], r as unknown as Record<string, unknown>) + "\n";
    }

    // Write to file or stdout
    if (outputArg) {
      const outputPath = path.resolve(process.cwd(), outputArg);
      fs.writeFileSync(outputPath, csvContent, { encoding: "utf-8" });
      console.error(`✓ CSV written to: ${outputPath}`);
    } else {
      process.stdout.write(csvContent);
    }
  }
}

// Allow running as a script directly:
if (import.meta?.url) {
  // In TS/ESM environments, this works; otherwise harmless.
}

ReactionStatsCli.runFromArgv(process.argv);
