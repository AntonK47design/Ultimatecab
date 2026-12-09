import { rules } from './config/rules';
import type {} from '@playgama/bridge/global';
import { BridgePlatform } from './platform/Platform';
import { Save } from './game/Save';

/**
 * Startup order required by the Playgama Bridge:
 * 1. initialise the Bridge (nothing of the game is loaded or drawn yet),
 * 2. load the save, then the game code and assets while reporting progress,
 * 3. send game_ready once the first playable frame is on screen (Game.start).
 */
async function boot() {
  const platform = new BridgePlatform();
  await platform.init();
  platform.loadingProgress(5);
  await Save.init(platform);
  platform.loadingProgress(15);

  const loading = document.createElement('div');
  loading.id = 'loading';
  loading.textContent = 'Loading…';
  document.body.appendChild(loading);

  const [{ default: RAPIER }, { Game }, { loadSettings }, { setDevice }, { debugEnabled }, { setLanguage }] = await Promise.all([
    import('@dimforge/rapier3d-compat'),
    import('./game/Game'),
    import('./game/Settings'),
    import('./platform/device'),
    import('./debug/DebugPanel'),
    import('./ui/i18n'),
    import('@fontsource/nunito/latin-700.css'),
    import('@fontsource/nunito/latin-800.css'),
    import('@fontsource/nunito/latin-900.css'),
    import('./style.css'),
  ]);
  platform.loadingProgress(55);
  loadSettings();
  setDevice(platform.deviceType, platform.name);
  setLanguage(platform.language);
  // canvas textures (shop signs, billboards) are drawn with the UI font
  await Promise.all([RAPIER.init(), document.fonts.load('900 64px Nunito').catch(() => undefined)]);
  platform.loadingProgress(80);
  const game = new Game(platform, document.getElementById('app')!);
  platform.loadingProgress(100);
  loading.remove();
  game.start();
  if (debugEnabled) Object.assign(window, { __game: game, __rules: rules });
}

boot().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading') ?? document.body.appendChild(document.createElement('div'));
  l.id = 'loading';
  l.textContent = 'Error: ' + (err?.message ?? err);
});
