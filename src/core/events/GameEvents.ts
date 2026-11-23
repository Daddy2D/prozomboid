/**
 * Gameplay event queue. The simulation stays headless: systems emit plain
 * events and the app layer decides how to present them (sound, haptics...).
 */
export type GameEventType =
  | 'shoot'
  | 'enemyShoot'
  | 'enemyNew'
  | 'hit'
  | 'wall'
  | 'kill'
  | 'pickup'
  | 'heal'
  | 'hurt'
  | 'levelup'
  | 'gameover'
  | 'explosion'
  | 'bossSpawn'
  | 'bossAggro'
  | 'bossEnrage'
  | 'bossTelegraph'
  | 'bossSlam'
  | 'bossBlink'
  | 'bossVolley'
  | 'bossSummon'
  | 'bossZones'
  | 'bossReward'
  | 'bossPhase2'
  | 'bossPhase3'
  | 'bossPhasePulse'
  | 'endgameUnlocked'
  | 'taskStarted'
  | 'taskCompleted'
  | 'revive'
  | 'victory'
  | 'weatherChange'
  | 'dayPhase'
  | 'biomeChange'
  | 'metroWarning'
  | 'auraGained'
  | 'biomeEvent'
  | 'rareDropSpawn'
  | 'rareDropReady'
  | 'rareDropCollected'
  | 'edgeWarning';

export interface GameEvent {
  type: GameEventType;
  x?: number;
  y?: number;
  /** Optional flavour, e.g. the weapon id for a shot. */
  variant?: string;
  /** Human-readable notification for the HUD toast. */
  message?: string;
}

export class GameEvents {
  private readonly queue: GameEvent[] = [];

  emit(event: GameEvent): void {
    // A hard cap protects the queue if a future system goes wild.
    if (this.queue.length >= 128) this.queue.shift();
    this.queue.push(event);
  }

  drain(out: GameEvent[]): GameEvent[] {
    out.length = 0;
    for (const event of this.queue) out.push(event);
    this.queue.length = 0;
    return out;
  }

  clear(): void {
    this.queue.length = 0;
  }
}
