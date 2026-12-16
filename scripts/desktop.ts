import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

/** Tauri has no --mode option, so forward it to its Vite build/dev command. */
export function desktopArgs(command: string, args: string[], releaseTag?: string): string[] {
  if (command !== 'build' && command !== 'dev') throw new Error('Expected build or dev');
  if (args.length !== 0 && (args.length !== 2 || args[0] !== '--mode')) {
    throw new Error('Use --mode <web|desktop-optimal|desktop-feedback|desktop-full|full|bioage>. In PowerShell: npm.cmd run desktop:build -- --mode desktop-full');
  }
  const mode = args[1] ?? 'desktop-optimal';
  if (!['web', 'desktop-optimal', 'desktop-feedback', 'desktop-full', 'full', 'bioage'].includes(mode)) throw new Error('Mode must be web, desktop-optimal, desktop-feedback, desktop-full, full, or bioage');

  const hook = command === 'build'
    ? {beforeBuildCommand: `npm run build -- --base / --outDir dist-desktop --mode ${mode}`}
    : {beforeDevCommand: `npm run dev -- --base / --port 1420 --strictPort --mode ${mode}`};
  const profile = mode === 'bioage'
    ? JSON.parse(readFileSync(new URL('../src-tauri/tauri.bioage.conf.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''))
    : {};
  if (releaseTag && command === 'build' && mode !== 'bioage') {
    const version = releaseTag.slice(1);
    if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(releaseTag) ||
        version.split('.').some((part, i) => Number(part) > (i === 2 ? 65535 : 255))) {
      throw new Error('Expected a Windows installer tag vMAJOR.MINOR.PATCH (maximum 255.255.65535)');
    }
    profile.version = version;
  }
  return [command, '--config', JSON.stringify({...profile, build: hook})];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = desktopArgs(process.argv[2], process.argv.slice(3), process.env.CNS_RELEASE_TAG);
  const cli = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js');
  const result = spawnSync(process.execPath, [cli, ...args], {stdio: 'inherit'});
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
