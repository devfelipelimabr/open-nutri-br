import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectInstallPlatform,
  getThemeColorForMode,
  isIOSUserAgent,
  isStandaloneDisplayMode,
  isSwNavigablePath,
  shouldShowInstallTrigger,
} from './pwaHelpers';

test('isIOSUserAgent detecta iPhone, iPad e iPadOS desktop mode', () => {
  assert.equal(isIOSUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'), true);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5), true);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0), false);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0'), false);
  assert.equal(detectInstallPlatform('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), 'ios');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0'), 'chromium-or-other');
});

test('isStandaloneDisplayMode detecta modos instalados em Android, Desktop e iOS', () => {
  assert.equal(isStandaloneDisplayMode({ matchMediaStandalone: true }), true);
  assert.equal(isStandaloneDisplayMode({ navigatorStandalone: true }), true);
  assert.equal(isStandaloneDisplayMode({ referrer: 'android-app://dev.discloud.nutrivinculo' }), true);
  assert.equal(isStandaloneDisplayMode({ matchMediaStandalone: false, navigatorStandalone: false }), false);
});

test('shouldShowInstallTrigger oculta botão quando já instalado e exibe para Chromium instalável ou iOS', () => {
  assert.equal(shouldShowInstallTrigger({ isInstalled: true, isInstallable: true, isIOS: false }), false);
  assert.equal(shouldShowInstallTrigger({ isInstalled: true, isInstallable: false, isIOS: true }), false);
  assert.equal(shouldShowInstallTrigger({ isInstalled: false, isInstallable: true, isIOS: false }), true);
  assert.equal(shouldShowInstallTrigger({ isInstalled: false, isInstallable: false, isIOS: true }), true);
  assert.equal(shouldShowInstallTrigger({ isInstalled: false, isInstallable: false, isIOS: false }), false);
});

test('getThemeColorForMode retorna cores válidas para claro e escuro', () => {
  assert.equal(getThemeColorForMode('light'), '#006E58');
  assert.equal(getThemeColorForMode('dark'), '#0D1716');
});

test('isSwNavigablePath exclui /api e /auth para preservar OAuth e privacidade LGPD', () => {
  assert.equal(isSwNavigablePath('/'), true);
  assert.equal(isSwNavigablePath('/calculadoras'), true);
  assert.equal(isSwNavigablePath('/admin'), true);
  assert.equal(isSwNavigablePath('/api/auth/me'), false);
  assert.equal(isSwNavigablePath('/auth/google'), false);
  assert.equal(isSwNavigablePath('/auth/callback'), false);
});
