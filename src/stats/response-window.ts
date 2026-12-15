import {isFeedback, isOptimal, isRhythmTrial, type TestSettings, type TrialResult} from "../config/domain.ts";
import {rhythmDelay} from "../domain/forced-rhythm.ts";

// Statistics accept late responses during the blank interval. Only rhythm changes
// that interval between blocks, so its upper bound depends on the recorded trial.
export function reactionTimeUpperBoundMs(settings: TestSettings) {
  if (isOptimal(settings)) return settings.exposureTime;
  if (isFeedback(settings)) return settings.feedback.maxExposure + settings.feedback.pause;
  return (trial: TrialResult) => {
    if (!isRhythmTrial(trial)) throw new Error("Missing rhythm speed");
    return settings.exposureTime + rhythmDelay(trial.rhythmSpeed);
  };
}
