import {isRhythmTrial, type ForcedRhythmSettings, type TrialResult} from "../config/domain.ts";
import {RHYTHM_FAILURE_PERCENT} from "../config/settings.ts";
import {isError} from "./outcomes.ts";

const MS_PER_MINUTE = 60_000;

// Speed controls only the blank interval. The exposure adds time to every trial.
export const rhythmDelay = (speed: number) => MS_PER_MINUTE / speed;

/**
 * A block includes only trials whose entire response window fits.
 * With 700 ms exposure and speed 30, each trial takes 700 + 2000 = 2700 ms.
 * Eleven finish in 29.7 s. The remaining 300 ms cannot fit another trial.
 *
 * The count is floor(blockMs / (exposureMs + 60000 / speed)).
 * Multiplying numerator and denominator by speed keeps both integers until
 * the final division, so a fractional delay cannot round an exact fit down.
 */
export function blockSize(settings: ForcedRhythmSettings, speed: number): number {
  const blockMs = settings.blockDuration * 1000;
  const scaledTrialMs = settings.exposureTime * speed + MS_PER_MINUTE;
  return Math.floor((blockMs * speed) / scaledTrialMs);
}

export interface RhythmBlock {
  readonly speed: number;
  readonly count: number;
  readonly errors: number;
}

export const failedBlock = (block: RhythmBlock) =>
  (block.errors / block.count) * 100 >= RHYTHM_FAILURE_PERCENT;

export const mobilitySpeed = (blocks: readonly RhythmBlock[]) =>
  blocks.filter(block => !failedBlock(block)).at(-1)?.speed;

export function rhythmBlocks(trials: readonly TrialResult[]): RhythmBlock[] {
  if (!trials.every(isRhythmTrial)) throw new Error("Missing rhythm speed");

  // A change in speed marks the first trial of the next block.
  const starts = trials.flatMap(({rhythmSpeed}, index) =>
    trials[index - 1]?.rhythmSpeed === rhythmSpeed ? [] : [{index, speed: rhythmSpeed}]);
  return starts.map(({index, speed}, position) => {
    const block = trials.slice(index, starts[position + 1]?.index);
    return {speed, count: block.length, errors: block.filter(trial => isError(trial.outcome)).length};
  });
}

export function isCompleteAssessment(settings: ForcedRhythmSettings, trials: readonly TrialResult[]): boolean {
  if (settings.training || trials.length === 0) return false;

  const validTrials = trials.every((trial, index) =>
    isRhythmTrial(trial) && trial.trialIndex === index && trial.exposureMs === settings.exposureTime);
  if (!validTrials) return false;

  const blocks = rhythmBlocks(trials);
  return blocks.every((block, index) => {
    const expectedSpeed = settings.initialSpeed + index * settings.acceleration;
    if (block.speed !== expectedSpeed || block.count !== blockSize(settings, expectedSpeed)) return false;

    // Only the final block may fail, and a passing final block means the session was aborted.
    const isFinalBlock = index === blocks.length - 1;
    return isFinalBlock ? failedBlock(block) : !failedBlock(block);
  });
}
