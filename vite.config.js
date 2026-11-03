import { defineConfig } from 'vite'
import { resolveFeatureProfile } from './src/config/feature-profiles.ts'

export default defineConfig(({mode}) => {
    resolveFeatureProfile(mode) // Reject unknown modes before building or serving.
    return {
        base: process.env.VITE_ASSET_BASE ?? '/vite-first/',
        // CNS Test keeps the default entry; only the standalone BioAge profile replaces it.
        plugins: mode === 'bioage' ? [{
            name: 'bioage-entry',
            transformIndexHtml: {
                order: 'pre',
                handler: (html) => html.replace('/src/main.ts', '/src/features/biological-age/standalone.ts'),
            },
        }] : [],
        server: {
            watch: {
                ignored: ["**/src-tauri/**"],
            },
        },
    }
})
