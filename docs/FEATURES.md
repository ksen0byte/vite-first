# Features

| Feature                                 | Flag                | Web | Desktop Optimal | Full |
|-----------------------------------------|---------------------|-----|---------|------|
| Ukrainian/English selector              | `languageSwitching` | On  | Off     | On   |
| Feedback mobility and strength modes    | `feedbackModes`     | On  | Off     | On   |
| Forced Rhythm                           | `forcedRhythm`      | On  | Off     | On   |
| Biological-age calculator               | `biologicalAge`     | Off | Off     | On   |
| Motor/sensory components and CPI        | `advancedAnalysis`  | On  | On      | On   |
| JSON import/export and profile printing | `dataTools`         | On  | On      | On   |

The `desktop-feedback` profile adds Feedback mobility and strength to Desktop Optimal. Optimal stays available and Forced Rhythm stays off.

Desktop Full (`desktop-full`) enables all features, including Forced Rhythm, language switching and biological age.

Always available: SVMR/CRT tests, all stimulus types, test settings, basic statistics
and charts, profiles/history, saving and themes. Desktop activation is required.

## Configure and build

Edit `featureProfiles['desktop-optimal']` in [`src/config/feature-profiles.ts`](../src/config/feature-profiles.ts).
Set a flag to `true` to enable it or `false` to hide it. For example,
`languageSwitching: false` hides the selector and uses Ukrainian.

In PowerShell, use `npm.cmd` so the `--` separator reaches npm unchanged.

```powershell
npm.cmd run desktop:build -- --mode desktop-feedback
npm.cmd run desktop:build                 # Desktop installer; desktop-optimal mode
npm.cmd run desktop:build -- --mode desktop-full   # Desktop installer; all features
npm.cmd run desktop:dev -- --mode desktop-full     # Desktop development; all features
npm.cmd run build -- --mode full           # Web build; all features
```

Modes: `web`, `desktop-optimal`, `desktop-feedback`, `desktop-full`, `bioage`, `full`. Ordinary web commands default to `web`;
desktop commands default to `desktop-optimal`. Rebuild after changing flags.
