import type {TrialOutcome} from "../config/domain.ts";

// Results and profiles show successful presses in the reaction-time statistics.
// These extra counts explain errors and correct decisions to withhold a press.
// Use isError for scoring: a correct rejection contributes no error.
export const ERRORS_AND_CORRECT_REJECTIONS = [
  "Miss", "FalseAlarm", "FalseStart", "MixUp", "CorrectRejection",
] as const satisfies readonly TrialOutcome[];

export type ErrorOrCorrectRejection = typeof ERRORS_AND_CORRECT_REJECTIONS[number];

export function isError(outcome: TrialOutcome): boolean {
  return outcome !== "Success" && outcome !== "CorrectRejection";
}
