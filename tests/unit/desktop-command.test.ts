import {describe, expect, it} from 'vitest';
import {desktopArgs} from '../../scripts/desktop.ts';

describe('desktop mode forwarding', () => {
  it.each(['desktop-optimal', 'desktop-feedback', 'desktop-full'])('uses the release tag for %s', mode => {
    const args = ['--mode', mode];
    expect(JSON.parse(desktopArgs('build', args, 'v1.12.3')[2]).version).toBe('1.12.3');
    expect(JSON.parse(desktopArgs('build', args, '')[2]).version).toBeUndefined();
  });

  it.each(['v1', 'v1.2.3-beta', 'v01.2.3', 'v256.0.0', 'v1.256.0', 'v1.0.65536'])(
    'rejects invalid installer tag %s', tag => {
      expect(() => desktopArgs('build', [], tag)).toThrow('Windows installer tag');
    });

  it.each(['build', 'dev'])('defaults %s to desktop-optimal mode', (command) => {
    const [action, configFlag, config] = desktopArgs(command, []);
    expect(action).toBe(command);
    expect(configFlag).toBe('--config');
    const hook = command === 'build' ? 'beforeBuildCommand' : 'beforeDevCommand';
    expect(JSON.parse(config).build[hook]).toContain('--mode desktop-optimal');
  });

  it.each(['desktop-optimal', 'desktop-feedback', 'desktop-full', 'full'])('forwards %s to Vite', mode => {
    const command = 'build';
    const args = desktopArgs(command, ['--mode', mode]);
    expect(args.slice(0, 2)).toEqual([command, '--config']);
    expect(JSON.parse(args[2]).build.beforeBuildCommand).toContain('--mode ' + mode);
    const dev = desktopArgs('dev', ['--mode', mode]);
    expect(JSON.parse(dev[2]).build.beforeDevCommand).toContain('--mode ' + mode);
  });

  it.each([
    ['--mode'], ['--mode', 'missing'], ['--mode=full'], ['full'],
    ['--mode', 'full', '--verbose'], ['--', '--mode', 'full'],
  ])('rejects unsupported arguments %j before launching Tauri', (...args) => {
    expect(() => desktopArgs('build', args)).toThrow();
  });

  it.each(['build', 'dev'])('gives BioAge a separate installed application identity for %s', (command) => {
    const config = JSON.parse(desktopArgs(command, ['--mode', 'bioage'])[2]);
    expect(config.productName).toBe('BioAge');
    expect(config.mainBinaryName).toBe('bioage');
    expect(config.identifier).toBe('com.cnstest.bioage');
    expect(config.app.windows[0].title).toBe('BioAge');
    expect(config.bundle.windows.wix.upgradeCode).toBe('6c899b2f-9827-46e2-bd6f-9ad1491c2787');
    const hook = command === 'build' ? 'beforeBuildCommand' : 'beforeDevCommand';
    expect(config.build[hook]).toContain('--mode bioage');
    expect(JSON.parse(desktopArgs(command, [])[2]).identifier).toBeUndefined();
  });
});
