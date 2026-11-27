import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/500.css';
import './style.css';
import './ui/design-system.css';
import { Game } from './app/Game';
import { createPlatform } from './core/platform';

const canvas = document.getElementById('game');
const uiRoot = document.getElementById('ui');
const boot = document.getElementById('boot');

/**
 * Mobile browsers report a layout viewport that is taller than the actually
 * visible area (address bar, toolbars, safe areas). Keep the app on the visual
 * viewport so the bottom HUD and menu buttons never leave the screen.
 */
function applyViewport(): void {
  const viewport = window.visualViewport;
  const width = Math.max(1, Math.round(viewport?.width ?? window.innerWidth));
  const height = Math.max(1, Math.round(viewport?.height ?? window.innerHeight));
  document.documentElement.style.setProperty('--app-width', `${width}px`);
  document.documentElement.style.setProperty('--app-height', `${height}px`);
}

applyViewport();
window.addEventListener('resize', applyViewport);
window.addEventListener('orientationchange', applyViewport);
window.visualViewport?.addEventListener('resize', applyViewport);
window.visualViewport?.addEventListener('scroll', applyViewport);

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Canvas element #game is missing');
}
if (!uiRoot) {
  throw new Error('UI root #ui is missing');
}

// Yandex moderation forbids the browser context menu inside the play field.
document.addEventListener('contextmenu', (event) => {
  const target = event.target;
  if (target instanceof Element && target.closest('#app')) {
    event.preventDefault();
  }
});

async function bootstrap(): Promise<void> {
  const platform = await createPlatform();
  const game = new Game(canvas as HTMLCanvasElement, uiRoot as HTMLElement, platform);

  boot?.remove();
  platform.ready();

  if (import.meta.env.DEV) {
    const debug = window as unknown as Record<string, unknown>;
    debug.__game = game;
    debug.__platform = platform;

    const { DevMenu } = await import('./dev/DevMenu');
    new DevMenu(game);
  }
}

void bootstrap();
