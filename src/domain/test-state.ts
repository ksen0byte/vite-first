// src/domain/test-state.ts

import {OptimalSettings, TrialResult} from "../config/domain";
import { EXPOSITION_DELAY_SEQUENCE, getStimulusFromSequence } from "./stimulus-sequences";
import {Stimulus} from "./types.ts";

export type TestState =
  | BetweenBlocksState
  | IdleState
  | CountingDownState
  | DelayedState
  | ShowingStimulusState
  | SpamDetectedState
  | FinishedState;

export interface BetweenBlocksState {
  readonly _tag: "BetweenBlocks";
}

export interface IdleState {
  readonly _tag: 'Idle';
}

export interface CountingDownState {
  readonly _tag: 'CountingDown';
  readonly count: number;
}

export interface DelayedState {
  readonly _tag: 'Delayed';
  readonly stimulusIndex: number;
  readonly delayMs: number;
}

export interface ShowingStimulusState {
  readonly _tag: 'ShowingStimulus';
  readonly stimulusIndex: number;
  readonly startTime: number;
  readonly stimulusValue: Stimulus; // "red" or whatever
}

export interface SpamDetectedState {
  readonly _tag: 'SpamDetected';
}

export interface FinishedState {
  readonly _tag: 'Finished';
  readonly reactionTimes: Map<number, TrialResult>;
}

// Transitions

export const toIdle = (): IdleState => ({ _tag: 'Idle' });

export const toCountingDown = (count: number): CountingDownState => ({
  _tag: 'CountingDown',
  count,
});

export const toDelayed = (
  stimulusIndex: number,
  delayMs: number
): DelayedState => ({
  _tag: 'Delayed',
  stimulusIndex,
  delayMs,
});

export const toShowingStimulus = (
  stimulusIndex: number,
  startTime: number,
  stimulusValue: Stimulus
): ShowingStimulusState => ({
  _tag: 'ShowingStimulus',
  stimulusIndex,
  startTime,
  stimulusValue,
});

export const toSpamDetected = (): SpamDetectedState => ({ _tag: 'SpamDetected' });

export const toFinished = (reactionTimes: Map<number, TrialResult>): FinishedState => ({
  _tag: 'Finished',
  reactionTimes,
});

// Domain logic helpers

export function getNextDelayForRandom(
  settings: OptimalSettings,
  stimulusIndex: number,
  randomValue: number,
): number {
  if (settings.usePregenerated.exposureDelay) {
    return getStimulusFromSequence(EXPOSITION_DELAY_SEQUENCE, stimulusIndex);
  }
  const [min, max] = settings.exposureDelay;
  return Math.floor(randomValue * (max - min + 1)) + min;
}

export function getNextDelay(settings: OptimalSettings, stimulusIndex: number): number {
  return getNextDelayForRandom(settings, stimulusIndex, Math.random());
}
