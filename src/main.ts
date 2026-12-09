import RAPIER from '@dimforge/rapier3d-compat';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './style.css';
import { Game } from './game/Game';
import { LocalPlatform } from './platform/Platform';
import { debugEnabled } from './debug/DebugPanel';

async function boot() {
  const platform = new LocalPlatform();
  // canvas textures (shop signs, billboards) are drawn with the UI font
  await Promise.all([RAPIER.init(), platform.init(), document.fonts.load('900 64px Nunito').catch(() => undefined)]);
  const game = new Game(platform, document.getElementById('app')!);
  document.getElementById('loading')?.remove();
  game.start();
  if (debugEnabled) (window as unknown as { __game: Game }).__game = game;
}

boot().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'Error: ' + (err?.message ?? err);
});
