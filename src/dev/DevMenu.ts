import type { Game } from '@/app/Game';
import { BOSSES, CHAMPION } from '@/game/content/bosses';
import './devMenu.css';

/**
 * Development-only overlay. It is dynamically imported behind
 * `import.meta.env.DEV`, so production builds do not ship or load it.
 */
export class DevMenu {
  private readonly root: HTMLElement;
  private readonly invincibleButton: HTMLButtonElement;
  private readonly toggleButton: HTMLButtonElement;
  private open = false;

  constructor(private readonly game: Game) {
    this.root = document.createElement('div');
    this.root.className = 'dev-menu';
    this.root.innerHTML = `
      <button class="dev-menu__toggle" data-dev-toggle type="button">DEV</button>
      <div class="dev-menu__panel is-hidden" data-dev-panel>
        <div class="dev-menu__head">
          <strong>DEV MENU</strong>
          <span>F2 / ~</span>
        </div>
        <button type="button" data-dev-level>+1 уровень</button>
        <button type="button" data-dev-invincible>Бессмертие: выкл</button>
        <button type="button" data-dev-endgame>Открыть эндгейм</button>
        <button type="button" data-dev-medals>+5 медалей</button>
        <div class="dev-menu__section">Вызвать босса</div>
        <div class="dev-menu__bosses" data-dev-bosses></div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.toggleButton = this.root.querySelector<HTMLButtonElement>('[data-dev-toggle]')!;
    this.invincibleButton = this.root.querySelector<HTMLButtonElement>('[data-dev-invincible]')!;
    const panel = this.root.querySelector<HTMLElement>('[data-dev-panel]')!;
    const bossesRoot = this.root.querySelector<HTMLElement>('[data-dev-bosses]')!;

    this.toggleButton.addEventListener('click', () => this.toggle());
    this.root.querySelector('[data-dev-level]')?.addEventListener('click', () => {
      this.game.devGrantLevel();
      this.refresh();
    });
    this.invincibleButton.addEventListener('click', () => {
      this.game.devSetInvincible(!this.game.devState().invincible);
      this.refresh();
    });
    this.root.querySelector('[data-dev-endgame]')?.addEventListener('click', () => {
      this.game.devUnlockEndgame();
      this.refresh();
    });
    this.root.querySelector('[data-dev-medals]')?.addEventListener('click', () => {
      this.game.devAddMedals(5);
    });

    for (const boss of [...BOSSES, CHAMPION]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = boss.name;
      button.addEventListener('click', () => {
        this.game.devSpawnBoss(boss.id);
        this.refresh();
      });
      bossesRoot.appendChild(button);
    }

    window.addEventListener('keydown', this.onKeyDown);
    panel.addEventListener('click', (event) => event.stopPropagation());
    this.refresh();
  }

  private toggle(): void {
    this.open = !this.open;
    this.root.querySelector('[data-dev-panel]')?.classList.toggle('is-hidden', !this.open);
    this.toggleButton.classList.toggle('is-active', this.open);
    this.refresh();
  }

  private refresh(): void {
    const state = this.game.devState();
    this.invincibleButton.textContent = `Бессмертие: ${state.invincible ? 'вкл' : 'выкл'}`;
    this.invincibleButton.classList.toggle('is-active', state.invincible);
    this.toggleButton.textContent = `DEV · ур.${state.level}`;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (event.code !== 'F2' && event.code !== 'Backquote') return;
    event.preventDefault();
    this.toggle();
  };
}
