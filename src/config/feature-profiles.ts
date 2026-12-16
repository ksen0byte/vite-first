/** Build configuration: edit these defaults or the profile overrides. */
export const featureDefaults = {
  languageSwitching: true,
  feedbackModes: true,
  forcedRhythm: true,
  biologicalAge: true,
  advancedAnalysis: true,
  dataTools: true,
} as const;

export type FeatureFlags = Readonly<Record<keyof typeof featureDefaults, boolean>>;

export const featureProfiles = {
  bioage: {biologicalAge: true, feedbackModes: false, forcedRhythm: false, advancedAnalysis: false, dataTools: false},
  full: {},
  web: {biologicalAge: false},
  'desktop-feedback': {forcedRhythm: false, biologicalAge: false, languageSwitching: false},
  desktop: {feedbackModes: false, forcedRhythm: false, biologicalAge: false, languageSwitching: false},
} satisfies Record<string, Partial<FeatureFlags>>;

export function resolveFeatureProfile(mode: string): FeatureFlags {
  switch (mode) {
    case 'development':
    case 'production':
    case 'test':
    case 'web':
      return {...featureDefaults, ...featureProfiles.web};
    case 'desktop-feedback':
    case 'desktop':
      return {...featureDefaults, ...featureProfiles[mode]};
    case 'bioage':
      return {...featureDefaults, ...featureProfiles.bioage};
    case 'full':
      return {...featureDefaults, ...featureProfiles.full};
    default:
      throw new Error(`Unknown feature mode "${mode}". Use web, desktop, desktop-feedback, full, or bioage.`);
  }
}
