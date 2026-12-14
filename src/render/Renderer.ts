import { COLORS } from '@/app/config';
import { characterSprites } from '@/render/characterSprites';
import { pixelFx } from '@/render/pixelFx';
import { tilePatterns } from '@/render/tilePatterns';
import { bufferSize, snapToPixel, worldScale } from '@/render/pixelScale';
import type { Entity, World } from '@/core/ecs/World';
import type { GraphicsQuality, Language } from '@/core/settings';
import {
  Comp,
  type Beam,
  type BossTag,
  type EnemyTag,
  type Health,
  type Pickup,
  type Projectile,
  type Renderable,
  type Transform,
  type Velocity,
  type Zone,
} from '@/game/components';
import type { City } from '@/game/city/City';
import { WORLD } from '@/app/config';
import { BOSS_BY_ID } from '@/game/content/bosses';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import type { RunState } from '@/game/RunState';
import type { MetroSnapshot } from '@/game/systems/metro';
import type { RareDropHudState } from '@/game/systems/rareDrops';
import { BOSS_ARENA_RADIUS } from '@/game/systems/bosses';
import type { Camera } from '@/render/Camera';
import { drawCity } from '@/render/CityRenderer';
import type { Effects } from '@/render/Effects';
import { getContentText } from '@/game/content/localization';

interface DepthEntry {
  entity: Entity;
  x: number;
  y: number;
  radius: number;
}

/**
 * Canvas 2D renderer. The public surface is deliberately small so the
 * implementation can be swapped for PixiJS/WebGL without touching gameplay.
 */
export class Renderer {
  private readonly screenCtx: CanvasRenderingContext2D;
  private ctx: CanvasRenderingContext2D;
  private readonly worldCanvas: HTMLCanvasElement;
  private readonly worldCtx: CanvasRenderingContext2D;
  private bufferWidth = 1;
  private bufferHeight = 1;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private screenShake = true;
  private flashReduction = false;
  private colorblind = false;
  private quality: GraphicsQuality = 'high';
  private language: Language = 'ru';

  private readonly depth: DepthEntry[] = [];
  private readonly depthScratch: Entity[] = [];
  private readonly enemySprites = new Map<string, HTMLCanvasElement>();
  private weatherGlow: HTMLCanvasElement | null = null;
  private viewLeft = 0;
  private viewRight = 0;
  private viewTop = 0;
  private viewBottom = 0;

  private readonly resizeObserver: ResizeObserver | null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D is not supported in this browser');
    this.screenCtx = context;
    this.ctx = context;

    this.worldCanvas = document.createElement('canvas');
    const worldContext = this.worldCanvas.getContext('2d', { alpha: false });
    if (!worldContext) throw new Error('Canvas 2D is not supported in this browser');
    this.worldCtx = worldContext;
    this.worldCtx.imageSmoothingEnabled = false;
    characterSprites.preload(['player', 'zombie', 'boss']);
    tilePatterns.preload();
    pixelFx.preload([
      'bullet-impact',
      'collect-burst',
      'cartoon-pow',
      'poof',
      'heart-pickup',
    ]);

    window.addEventListener('resize', this.handleResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
    } else {
      this.resizeObserver = null;
    }
    this.resize();
  }

  getViewRadius(zoom: number): number {
    return Math.hypot(this.width, this.height) / (2 * zoom);
  }

  setScreenShake(enabled: boolean): void {
    this.screenShake = enabled;
  }

  setLanguage(language: Language): void {
    this.language = language;
  }

  setFlashReduction(enabled: boolean): void {
    this.flashReduction = enabled;
  }

  setColorblind(enabled: boolean): void {
    this.colorblind = enabled;
  }

  setQuality(quality: GraphicsQuality): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.enemySprites.clear();
    this.resize();
  }

  dispose(): void {
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
  }

  private readonly handleResize = (): void => {
    this.resize();
  };

  /**
   * Canvas CSS size is controlled by the stylesheet (100% of the app).
   * Measure layout instead of window.innerWidth and only resize the backing
   * buffer, otherwise inline styles freeze the canvas at its initial size.
   */
  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width || window.innerWidth);
    const height = Math.max(1, rect.height || window.innerHeight);
    const cap =
      this.quality === 'low' ? 1 : this.quality === 'medium' ? 1.25 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);

    if (width === this.width && height === this.height && dpr === this.dpr) return;

    if (dpr !== this.dpr) this.enemySprites.clear();
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));

    const buffer = bufferSize(width, height);
    if (buffer.width !== this.bufferWidth || buffer.height !== this.bufferHeight) {
      this.bufferWidth = buffer.width;
      this.bufferHeight = buffer.height;
      this.worldCanvas.width = buffer.width;
      this.worldCanvas.height = buffer.height;
      this.worldCtx.imageSmoothingEnabled = false;
    }
  }

  render(
    world: World,
    run: RunState,
    effects: Effects,
    city: City,
    metro: MetroSnapshot,
    rareDrop: RareDropHudState | null,
    camera: Camera,
    alpha: number,
    isMenu: boolean,
  ): void {
    const ctx = this.worldCtx;
    this.ctx = ctx;
    const zoom = camera.zoom;
    const scale = worldScale(zoom);
    const unitsPerPixel = scale > 0 ? 1 / scale : 1;
    const shakeX =
      this.screenShake && run.shake > 0
        ? (Math.random() * 2 - 1) * run.shake * 11
        : 0;
    const shakeY =
      this.screenShake && run.shake > 0
        ? (Math.random() * 2 - 1) * run.shake * 11
        : 0;
    const camX = snapToPixel(camera.x + shakeX, unitsPerPixel);
    const camY = snapToPixel(camera.y + shakeY, unitsPerPixel);

    const halfWidth = this.width / (2 * zoom);
    const halfHeight = this.height / (2 * zoom);
    this.viewLeft = camX - halfWidth - 80;
    this.viewRight = camX + halfWidth + 80;
    this.viewTop = camY - halfHeight - 80;
    this.viewBottom = camY + halfHeight + 80;

    // World pass: low-resolution buffer, one buffer pixel per WORLD_PIXEL_CSS.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = COLORS.asphalt;
    ctx.fillRect(0, 0, this.bufferWidth, this.bufferHeight);

    ctx.setTransform(
      scale,
      0,
      0,
      scale,
      this.bufferWidth / 2 - camX * scale,
      this.bufferHeight / 2 - camY * scale,
    );

    drawCity(
      ctx,
      city,
      this.viewLeft,
      this.viewTop,
      this.viewRight,
      this.viewBottom,
      this.quality !== 'low',
    );
    this.drawWorldEdge(ctx, run);
    if (!isMenu) this.drawMetroTrain(metro, run);
    this.drawZones(world, run);
    if (!isMenu) this.drawBossArena(world, run);
    this.drawPickups(world, run, alpha);
    this.drawDepthLayer(world, run, alpha);
    this.drawClassObjects(ctx, run);
    this.drawProjectiles(world, run, alpha);
    this.drawBeams(world, run);
    if (!isMenu) this.drawBossTelegraphs(world, run);
    effects.drawWorld(ctx);

    // Upscale the buffer without smoothing, then draw crisp text on top.
    const screen = this.screenCtx;
    this.ctx = screen;
    screen.setTransform(1, 0, 0, 1, 0, 0);
    screen.imageSmoothingEnabled = false;
    screen.drawImage(
      this.worldCanvas,
      0,
      0,
      this.bufferWidth,
      this.bufferHeight,
      0,
      0,
      this.canvas.width,
      this.canvas.height,
    );
    screen.imageSmoothingEnabled = true;

    screen.setTransform(
      this.dpr * zoom,
      0,
      0,
      this.dpr * zoom,
      this.dpr * (this.width / 2 - camX * zoom),
      this.dpr * (this.height / 2 - camY * zoom),
    );
    effects.drawText(screen);

    // Screen-space post effects.
    screen.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawVignette();
    if (run.hitFlash > 0) {
      const flash = run.hitFlash * 0.24 * (this.flashReduction ? 0.35 : 1);
      screen.fillStyle = `rgba(255, 42, 42, ${flash.toFixed(3)})`;
      screen.fillRect(0, 0, this.width, this.height);
    }
    if (!isMenu) this.drawWeatherOverlay(world, run, camX, camY, zoom);
    if (!isMenu) this.drawBossMarker(world, run, camX, camY, zoom);
    if (!isMenu) this.drawRareDropMarker(rareDrop, run, camX, camY, zoom);
    if (isMenu) {
      screen.fillStyle = 'rgba(4, 8, 5, 0.35)';
      screen.fillRect(0, 0, this.width, this.height);
    }
  }

  private drawDepthLayer(world: World, run: RunState, alpha: number): void {
    const ctx = this.ctx;
    this.depth.length = 0;

    const playerTransform = world.get<Transform>(run.player, Comp.Transform);
    const playerRenderable = world.get<Renderable>(run.player, Comp.Renderable);
    if (playerTransform && playerRenderable) {
      this.depth.push({
        entity: run.player,
        x: playerTransform.px + (playerTransform.x - playerTransform.px) * alpha,
        y: playerTransform.py + (playerTransform.y - playerTransform.py) * alpha,
        radius: playerRenderable.radius,
      });
    }

    for (const entity of world.queryInto(
      Comp.EnemyTag | Comp.Transform | Comp.Renderable,
      this.depthScratch,
    )) {
      const transform = world.get<Transform>(entity, Comp.Transform);
      const renderable = world.get<Renderable>(entity, Comp.Renderable);
      if (!transform || !renderable) continue;

      const x = transform.px + (transform.x - transform.px) * alpha;
      const y = transform.py + (transform.y - transform.py) * alpha;
      if (x < this.viewLeft || x > this.viewRight || y < this.viewTop || y > this.viewBottom) {
        continue;
      }
      this.depth.push({ entity, x, y, radius: renderable.radius });
    }

    this.depth.sort((a, b) => a.y - b.y);
    for (const entry of this.depth) {
      const renderable = world.get<Renderable>(entry.entity, Comp.Renderable);
      if (!renderable) continue;
      if (renderable.kind === 'player') {
        this.drawPlayer(entry.x, entry.y, entry.radius, run);
      } else if (renderable.kind === 'boss') {
        this.drawBoss(world, entry.entity, entry.x, entry.y, entry.radius, run);
      } else {
        this.drawEnemy(world, entry.entity, entry.x, entry.y, entry.radius, run);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawPlayer(x: number, y: number, radius: number, run: RunState): void {
    const ctx = this.ctx;
    const invulnerable = run.time < run.playerInvulnUntil;
    ctx.globalAlpha = invulnerable ? 0.55 + 0.45 * Math.abs(Math.sin(run.time * 34)) : 1;

    const drawn = characterSprites.draw(
      ctx,
      'player',
      x,
      y + radius * 0.95,
      radius * 3.0,
      run.time,
      {
        tag: run.time < run.attackUntil ? 'fire' : 'walk',
        flip: run.facingX < 0,
      },
    );
    if (!drawn) {
      ctx.fillStyle = COLORS.player;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#171913';
      ctx.stroke();

      ctx.fillStyle = COLORS.playerCore;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.42, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(23, 25, 19, 0.82)';
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (run.cemeteryAura) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 224, 138, 0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(x, y, radius + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private paintEnemyBody(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    flashing: boolean,
    defId: string | undefined,
    detail: boolean,
  ): void {
    if (
      characterSprites.draw(
        ctx,
        'zombie',
        x,
        y + radius * 0.95,
        radius * 3.1,
        performance.now() / 1000,
        { tint: color },
      )
    ) {
      if (flashing) {
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = '#fff3e0';
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (detail) this.drawEnemySilhouette(ctx, x, y, radius, defId);
      return;
    }

    ctx.fillStyle = flashing ? '#fff3e0' : color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(18, 8, 8, 0.65)';
    ctx.stroke();

    // Simple face marks: two eyes, offset upward.
    ctx.fillStyle = 'rgba(22, 10, 10, 0.82)';
    ctx.beginPath();
    ctx.arc(
      x - radius * 0.32,
      y - radius * 0.14,
      Math.max(1.4, radius * 0.13),
      0,
      Math.PI * 2,
    );
    ctx.arc(
      x + radius * 0.32,
      y - radius * 0.14,
      Math.max(1.4, radius * 0.13),
      0,
      Math.PI * 2,
    );
    ctx.fill();
    if (detail) this.drawEnemySilhouette(ctx, x, y, radius, defId);
  }

  /**
   * Enemy bodies repeat per type and radius, so they are baked once at the
   * current device scale. Status rings and health bars stay dynamic.
   */
  private enemySprite(
    defId: string | undefined,
    radius: number,
    color: string,
    flashing: boolean,
    detail: boolean,
  ): HTMLCanvasElement | null {
    if (!defId || typeof document === 'undefined') return null;

    const ratio = Math.min(this.dpr, 2);
    const half = Math.ceil(radius * 1.5) + 4;
    const size = half * 2;
    const key = `${defId}|${radius.toFixed(2)}|${color}|${flashing ? 1 : 0}|${detail ? 1 : 0}|${ratio.toFixed(2)}`;
    const cached = this.enemySprites.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(size * ratio));
    canvas.height = Math.max(1, Math.ceil(size * ratio));
    const context = canvas.getContext('2d');
    if (!context) return null;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.translate(half, half);
    this.paintEnemyBody(
      context,
      0,
      0,
      radius,
      color,
      flashing,
      defId,
      detail,
    );

    if (this.enemySprites.size >= 96) this.enemySprites.clear();
    this.enemySprites.set(key, canvas);
    return canvas;
  }

  private drawEnemySilhouette(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    defId: string | undefined,
  ): void {
    if (!defId) return;
    const ink = 'rgba(20, 14, 12, 0.7)';
    const bone = 'rgba(230, 221, 196, 0.5)';

    switch (defId) {
      case 'runner':
        ctx.strokeStyle = 'rgba(230, 221, 196, 0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - radius - 9, y - 5);
        ctx.lineTo(x - radius - 2, y - 5);
        ctx.moveTo(x - radius - 9, y + 5);
        ctx.lineTo(x - radius - 2, y + 5);
        ctx.stroke();
        break;
      case 'spitter':
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.ellipse(
          x,
          y - radius * 0.62,
          radius * 0.18,
          radius * 0.38,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        break;
      case 'bloater':
        ctx.fillStyle = 'rgba(20, 14, 12, 0.35)';
        ctx.beginPath();
        ctx.arc(x - radius * 0.42, y + radius * 0.34, radius * 0.12, 0, Math.PI * 2);
        ctx.arc(x + radius * 0.38, y + radius * 0.42, radius * 0.12, 0, Math.PI * 2);
        ctx.arc(x + radius * 0.05, y + radius * 0.58, radius * 0.12, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'bomber':
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y - radius * 0.9);
        ctx.quadraticCurveTo(
          x + radius * 0.35,
          y - radius * 1.3,
          x + radius * 0.5,
          y - radius * 1.05,
        );
        ctx.stroke();
        ctx.fillStyle = '#f26a2e';
        ctx.beginPath();
        ctx.arc(x + radius * 0.5, y - radius * 1.05, 2.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'brute':
        ctx.fillStyle = bone;
        for (let index = 0; index < 2; index += 1) {
          const side = index === 0 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(x + side * radius * 0.5, y - radius * 0.7);
          ctx.lineTo(x + side * radius * 0.82, y - radius * 1.05);
          ctx.lineTo(x + side * radius * 0.28, y - radius * 0.82);
          ctx.closePath();
          ctx.fill();
        }
        break;
      case 'tank':
        ctx.strokeStyle = 'rgba(184, 198, 216, 0.45)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, y, radius * 0.9, -0.9, 0.9);
        ctx.stroke();
        break;
      case 'screamer':
        ctx.fillStyle = 'rgba(18, 10, 10, 0.8)';
        ctx.beginPath();
        ctx.ellipse(x, y + radius * 0.28, radius * 0.22, radius * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'burrower':
        ctx.strokeStyle = bone;
        ctx.lineWidth = 2;
        for (let index = 0; index < 2; index += 1) {
          const side = index === 0 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(x + side * radius * 0.72, y + radius * 0.4);
          ctx.lineTo(x + side * radius * 1.08, y + radius * 0.72);
          ctx.stroke();
        }
        break;
      case 'drowned':
        ctx.strokeStyle = 'rgba(120, 190, 190, 0.28)';
        ctx.lineWidth = 2;
        for (let index = -1; index <= 1; index += 1) {
          const offset = index * 0.35;
          ctx.beginPath();
          ctx.moveTo(x + radius * offset, y + radius * 0.8);
          ctx.lineTo(x + radius * offset, y + radius * 1.12);
          ctx.stroke();
        }
        break;
      case 'sapper':
        ctx.strokeStyle = bone;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y - radius * 0.25, radius * 0.6, Math.PI, 0);
        ctx.stroke();
        break;
      case 'overseer':
      case 'tunnel_horror':
      case 'gravedigger':
      case 'infected':
      case 'looter':
      case 'boatswain':
        ctx.fillStyle = bone;
        for (let index = -1; index <= 1; index += 1) {
          ctx.beginPath();
          ctx.moveTo(x + index * radius * 0.3, y - radius * 0.72);
          ctx.lineTo(x + index * radius * 0.3 - radius * 0.12, y - radius * 1.02);
          ctx.lineTo(x + index * radius * 0.3 + radius * 0.12, y - radius * 1.02);
          ctx.closePath();
          ctx.fill();
        }
        break;
    }
  }

  private drawEnemy(
    world: World,
    entity: Entity,
    x: number,
    y: number,
    radius: number,
    run: RunState,
  ): void {
    const ctx = this.ctx;
    const renderable = world.get<Renderable>(entity, Comp.Renderable);
    const tag = world.get<EnemyTag>(entity, Comp.EnemyTag);
    if (!renderable) return;

    const phased = tag ? run.time < tag.invulnUntil : false;
    const bursting = tag?.ability === 'burst' && run.time < tag.specialUntil;
    const flashing = (tag?.flash ?? 0) > 0;
    const detail = this.quality !== 'low';
    const sprite = this.enemySprite(
      tag?.defId,
      radius,
      renderable.color,
      flashing,
      detail,
    );

    ctx.save();
    ctx.globalAlpha = phased ? 0.35 : 1;

    if (sprite) {
      const half = Math.ceil(radius * 1.5) + 4;
      ctx.drawImage(sprite, x - half, y - half, half * 2, half * 2);
    } else {
      this.paintEnemyBody(
        ctx,
        x,
        y,
        radius,
        renderable.color,
        flashing,
        tag?.defId,
        detail,
      );
    }
    ctx.restore();

    if (phased) {
      ctx.save();
      ctx.strokeStyle = 'rgba(120, 220, 255, 0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (tag?.ability === 'bulletImmune') {
      ctx.save();
      ctx.strokeStyle = 'rgba(184, 198, 216, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (bursting) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 180, 90, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (tag?.elite) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 212, 94, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(x, y, radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const health = world.get<Health>(entity, Comp.Health);
    const def = tag ? ENEMY_BY_ID.get(tag.defId) : undefined;
    if (def?.miniBoss && health && health.hp > 0) {
      const width = Math.max(76, radius * 3.2);
      const height = 6;
      const left = x - width / 2;
      const top = y - radius - 26;
      const ratio = Math.max(0, health.hp / health.maxHp);
      const name = getContentText(
        this.language,
        `enemy:${tag?.defId}`,
        def.name,
      ).name;

      ctx.save();
      ctx.font = '500 10px "IBM Plex Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(11, 14, 13, 0.92)';
      ctx.strokeText(name, x, top - 7);
      ctx.fillStyle = '#e6ddc4';
      ctx.fillText(name, x, top - 7);

      ctx.fillStyle = 'rgba(13, 17, 15, 0.9)';
      ctx.fillRect(left, top, width, height);
      ctx.fillStyle = '#f26a2e';
      ctx.fillRect(left, top, width * ratio, height);
      ctx.strokeStyle = 'rgba(230, 221, 196, 0.48)';
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, top + 0.5, width - 1, height - 1);
      ctx.restore();
    } else if (health && health.hp < health.maxHp - 0.5 && health.hp > 0) {
      const width = radius * 2;
      const height = 4;
      const left = x - radius;
      const top = y - radius - 10;
      ctx.fillStyle = 'rgba(13, 17, 15, 0.84)';
      ctx.fillRect(left, top, width, height);
      ctx.fillStyle = '#b3261e';
      ctx.fillRect(left, top, width * Math.max(0, health.hp / health.maxHp), height);
    }
  }

  private drawBoss(
    world: World,
    entity: Entity,
    x: number,
    y: number,
    radius: number,
    run: RunState,
  ): void {
    const ctx = this.ctx;
    const renderable = world.get<Renderable>(entity, Comp.Renderable);
    const tag = world.get<BossTag>(entity, Comp.BossTag);
    const def = tag ? BOSS_BY_ID.get(tag.defId) : undefined;
    const accent = def?.accent ?? '#ff9a5c';
    const dormant = tag ? !tag.noticed : false;
    const pulse = 1 + Math.sin(run.time * 4 + entity) * 0.035;

    ctx.save();
    ctx.globalAlpha = dormant ? 0.62 : 1;

    // Signature aura.
    ctx.strokeStyle = tag?.enraged ? '#ff5a3c' : accent;
    ctx.lineWidth = 3;
    if (dormant) ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(x, y, radius + 9 + Math.sin(run.time * 3 + entity) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const bossDrawn = characterSprites.draw(
      ctx,
      'boss',
      x,
      y + radius * 0.95,
      Math.max(radius * 3.4, 96),
      run.time,
      {
        tint: renderable?.color ?? '#b23b3b',
        tintEye: accent,
        tag: 'idle',
      },
    );
    if (bossDrawn) {
      ctx.restore();
      return;
    }

    ctx.fillStyle = tag?.enraged ? '#c93f36' : renderable?.color ?? '#b23b3b';
    ctx.beginPath();
    ctx.arc(x, y, radius * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(8, 8, 8, 0.8)';
    ctx.stroke();

    // Bone rim separates bosses from the red/orange trash crowd.
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(230, 221, 196, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, radius * pulse + 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(18, 10, 10, 0.52)';
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    // Three eyes read as "boss" at a glance.
    ctx.fillStyle = tag?.enraged ? '#ffe0d0' : accent;
    for (let i = 0; i < 3; i += 1) {
      const angle = -Math.PI / 2 + (i - 1) * 0.55;
      ctx.beginPath();
      ctx.arc(
        x + Math.cos(angle) * radius * 0.42,
        y + Math.sin(angle) * radius * 0.42,
        Math.max(2.5, radius * 0.085),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    const health = world.get<Health>(entity, Comp.Health);
    if (health && health.hp < health.maxHp - 0.5) {
      const width = radius * 2.6;
      const height = 6;
      const left = x - width / 2;
      const top = y - radius - 18;
      ctx.fillStyle = 'rgba(5, 8, 6, 0.85)';
      ctx.fillRect(left, top, width, height);
      ctx.fillStyle = '#ff5a5a';
      ctx.fillRect(
        left,
        top,
        width * Math.max(0, health.hp / health.maxHp),
        height,
      );
    }
    ctx.restore();
  }

  private drawBossTelegraphs(world: World, run: RunState): void {
    const ctx = this.ctx;
    const bosses = world.query(Comp.BossTag | Comp.Transform);
    if (bosses.length === 0) return;

    ctx.save();
    for (const entity of bosses) {
      const tag = world.get<BossTag>(entity, Comp.BossTag);
      if (!tag || tag.telegraph === 'none') continue;

      if (tag.telegraph === 'line') {
        const alpha = 0.16 + 0.1 * Math.sin(run.time * 20);
        ctx.save();
        ctx.translate(tag.telegraphX, tag.telegraphY);
        ctx.rotate(Math.atan2(tag.dirY, tag.dirX));
        ctx.fillStyle = `rgba(255, 70, 60, ${alpha.toFixed(3)})`;
        ctx.fillRect(0, -tag.telegraphWidth / 2, tag.telegraphLength, tag.telegraphWidth);
        ctx.strokeStyle = 'rgba(255, 140, 115, 0.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([18, 14]);
        ctx.strokeRect(
          0,
          -tag.telegraphWidth / 2,
          tag.telegraphLength,
          tag.telegraphWidth,
        );
        ctx.setLineDash([]);

        // Arrow head at the end of the charge lane.
        const length = tag.telegraphLength;
        ctx.fillStyle = 'rgba(255, 110, 85, 0.55)';
        ctx.beginPath();
        ctx.moveTo(length + 18, 0);
        ctx.lineTo(length - 16, -tag.telegraphWidth * 0.55);
        ctx.lineTo(length - 16, tag.telegraphWidth * 0.55);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        continue;
      }

      const alpha = 0.1 + 0.08 * Math.sin(run.time * 18);
      ctx.fillStyle = `rgba(255, 90, 60, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(
        tag.telegraphX,
        tag.telegraphY,
        tag.telegraphRadius,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 150, 115, 0.8)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 10]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawBossMarker(
    world: World,
    run: RunState,
    camX: number,
    camY: number,
    zoom: number,
  ): void {
    const bosses = world.query(Comp.BossTag | Comp.Transform);
    if (bosses.length === 0) return;

    const entity = bosses[0];
    const transform = world.get<Transform>(entity, Comp.Transform);
    const tag = world.get<BossTag>(entity, Comp.BossTag);
    if (!transform || !tag) return;

    const def = BOSS_BY_ID.get(tag.defId);
    const name = getContentText(
      this.language,
      `boss:${tag.defId}`,
      def?.name ?? 'Босс',
    ).name;
    const color = this.colorblind
      ? tag.noticed
        ? '#ff9d3c'
        : '#4cc9ff'
      : tag.noticed
        ? '#ff6b5c'
        : '#ffd45e';
    const ctx = this.ctx;
    const sx = (transform.x - camX) * zoom + this.width / 2;
    const sy = (transform.y - camY) * zoom + this.height / 2;
    const margin = 64;
    // The marker is an off-screen pointer; on screen the boss speaks for itself.
    if (
      sx > margin &&
      sx < this.width - margin &&
      sy > margin &&
      sy < this.height - margin
    ) {
      return;
    }
    const pulse = 0.75 + 0.25 * Math.abs(Math.sin(run.time * 3.5));

    const playerTransform = world.get<Transform>(run.player, Comp.Transform);
    const distance = playerTransform
      ? Math.hypot(transform.x - playerTransform.x, transform.y - playerTransform.y)
      : 0;

    ctx.save();
    ctx.globalAlpha = pulse;

    const onScreen =
      sx > margin &&
      sx < this.width - margin &&
      sy > margin &&
      sy < this.height - margin;

    if (onScreen) {
      const markerY = Math.max(30, sy - 62);
      this.drawMarkerDiamond(ctx, sx, markerY, color, run.time);
      ctx.fillStyle = 'rgba(8, 12, 9, 0.82)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${name} · ${this.distanceLabel(distance)}`;
      const width = ctx.measureText(label).width + 16;
      ctx.fillRect(sx - width / 2, markerY + 16, width, 20);
      ctx.strokeRect(sx - width / 2, markerY + 16, width, 20);
      ctx.fillStyle = color;
      ctx.fillText(label, sx, markerY + 26);
      ctx.restore();
      return;
    }

    const centerX = this.width / 2;
    const centerY = this.height / 2;
    const dx = sx - centerX;
    const dy = sy - centerY;
    const edgeX = dx === 0 ? Number.POSITIVE_INFINITY : (centerX - margin) / Math.abs(dx);
    const edgeY = dy === 0 ? Number.POSITIVE_INFINITY : (centerY - margin) / Math.abs(dy);
    const scale = Math.min(edgeX, edgeY);
    const px = centerX + dx * scale;
    const py = centerY + dy * scale;
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-9, -10);
    ctx.lineTo(-9, 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(8, 10, 8, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    const label = `${name} · ${this.distanceLabel(distance)}`;
    ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = ctx.measureText(label).width + 18;
    const labelY = py < centerY ? py + 26 : py - 26;
    ctx.fillStyle = 'rgba(8, 12, 9, 0.82)';
    ctx.fillRect(px - labelWidth / 2, labelY - 10, labelWidth, 20);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px - labelWidth / 2, labelY - 10, labelWidth, 20);
    ctx.fillStyle = color;
    ctx.fillText(label, px, labelY);
    ctx.restore();
  }

  private distanceLabel(distance: number): string {
    const value = Math.max(0, Math.round(distance / 10));
    return `${value} ${this.language === 'ru' ? 'м' : 'm'}`;
  }

  private drawMarkerDiamond(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 1.5);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(8, 10, 8, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawMetroTrain(metro: MetroSnapshot, run: RunState): void {
    if (metro.phase === 'idle') return;

    const ctx = this.ctx;
    const horizontal = metro.axis === 'horizontal';
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(run.time * 9));

    ctx.save();

    // Track / warning line.
    ctx.strokeStyle =
      metro.phase === 'warning'
        ? `rgba(255, 210, 90, ${(0.35 + pulse * 0.4).toFixed(3)})`
        : 'rgba(210, 220, 230, 0.24)';
    ctx.lineWidth = metro.phase === 'warning' ? 4 : 7;
    ctx.setLineDash(metro.phase === 'warning' ? [26, 18] : []);
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(this.viewLeft, metro.track);
      ctx.lineTo(this.viewRight, metro.track);
    } else {
      ctx.moveTo(metro.track, this.viewTop);
      ctx.lineTo(metro.track, this.viewBottom);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    if (metro.phase === 'warning') {
      // Direction arrows along the track.
      const positive =
        metro.direction === 'left-right' || metro.direction === 'top-bottom';
      const start = horizontal ? this.viewLeft : this.viewTop;
      const end = horizontal ? this.viewRight : this.viewBottom;
      const step = 230;
      const first = Math.floor(start / step) * step;
      ctx.fillStyle = `rgba(255, 220, 110, ${(0.45 + pulse * 0.4).toFixed(3)})`;
      for (let value = first; value < end; value += step) {
        const x = horizontal ? value : metro.track;
        const y = horizontal ? metro.track : value;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(horizontal ? (positive ? 0 : Math.PI) : positive ? Math.PI / 2 : -Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(-12, -12);
        ctx.lineTo(-12, 12);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else {
      const halfLength = metro.length / 2;
      const halfWidth = metro.width / 2;
      const left = horizontal ? metro.x - halfLength : metro.x - halfWidth;
      const top = horizontal ? metro.y - halfWidth : metro.y - halfLength;
      const width = horizontal ? metro.length : metro.width;
      const height = horizontal ? metro.width : metro.length;

      // Shadow and body.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(left + 12, top + 14, width, height);
      ctx.fillStyle = '#2b3540';
      ctx.fillRect(left, top, width, height);
      ctx.strokeStyle = 'rgba(8, 12, 16, 0.85)';
      ctx.lineWidth = 3;
      ctx.strokeRect(left + 1, top + 1, width - 2, height - 2);

      // Carriage seams.
      ctx.strokeStyle = 'rgba(8, 12, 16, 0.55)';
      ctx.lineWidth = 2;
      for (let offset = 180; offset < (horizontal ? width : height); offset += 180) {
        if (horizontal) {
          ctx.beginPath();
          ctx.moveTo(left + offset, top + 4);
          ctx.lineTo(left + offset, top + height - 4);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(left + 4, top + offset);
          ctx.lineTo(left + width - 4, top + offset);
          ctx.stroke();
        }
      }

      // Windows and red hazard stripe.
      ctx.fillStyle = 'rgba(150, 215, 255, 0.5)';
      if (horizontal) {
        for (let offset = 40; offset < width - 40; offset += 95) {
          ctx.fillRect(left + offset, top + 12, 44, 12);
          ctx.fillRect(left + offset, top + height - 24, 44, 12);
        }
        ctx.fillStyle = 'rgba(220, 65, 50, 0.7)';
        ctx.fillRect(left + 8, top + height / 2 - 3, width - 16, 6);
      } else {
        for (let offset = 40; offset < height - 40; offset += 95) {
          ctx.fillRect(left + 12, top + offset, 12, 44);
          ctx.fillRect(left + width - 24, top + offset, 12, 44);
        }
        ctx.fillStyle = 'rgba(220, 65, 50, 0.7)';
        ctx.fillRect(left + width / 2 - 3, top + 8, 6, height - 16);
      }

      // Headlights on the leading edge.
      const positive =
        metro.direction === 'left-right' || metro.direction === 'top-bottom';
      ctx.fillStyle = '#fff6c8';
      if (horizontal) {
        const frontX = positive ? left + width - 12 : left + 2;
        ctx.fillRect(frontX, top + 10, 10, 16);
        ctx.fillRect(frontX, top + height - 26, 10, 16);
      } else {
        const frontY = positive ? top + height - 12 : top + 2;
        ctx.fillRect(left + 10, frontY, 16, 10);
        ctx.fillRect(left + width - 26, frontY, 16, 10);
      }
    }

    ctx.restore();
  }

  private drawBeams(world: World, run: RunState): void {
    const ctx = this.ctx;
    const beams = world.query(Comp.Beam);

    for (const entity of beams) {
      const beam = world.get<Beam>(entity, Comp.Beam);
      if (!beam) continue;

      const life = Math.max(0, beam.ttl / beam.maxTtl);
      const pulse = 0.72 + Math.sin(run.time * 26 + entity) * 0.18;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.12 * life * pulse;
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = beam.width * 2.1;
      ctx.beginPath();
      ctx.moveTo(beam.x1, beam.y1);
      ctx.lineTo(beam.x2, beam.y2);
      ctx.stroke();

      ctx.globalAlpha = 0.78 * life;
      ctx.lineWidth = beam.width;
      ctx.stroke();

      ctx.globalAlpha = 0.8 * life;
      ctx.strokeStyle = '#fff4dc';
      ctx.lineWidth = Math.max(1.2, beam.width * 0.26);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawProjectiles(world: World, run: RunState, alpha: number): void {
    const ctx = this.ctx;
    ctx.lineCap = 'round';

    for (const entity of world.query(Comp.Projectile | Comp.Transform | Comp.Renderable)) {
      const transform = world.get<Transform>(entity, Comp.Transform);
      const renderable = world.get<Renderable>(entity, Comp.Renderable);
      const projectile = world.get<Projectile>(entity, Comp.Projectile);
      if (!transform || !renderable || !projectile) continue;

      const x = transform.px + (transform.x - transform.px) * alpha;
      const y = transform.py + (transform.y - transform.py) * alpha;
      if (x < this.viewLeft || x > this.viewRight || y < this.viewTop || y > this.viewBottom) {
        continue;
      }

      if (projectile.explosionRadius > 0) {
        ctx.globalAlpha = 0.28 + 0.12 * Math.sin(run.time + entity);
        ctx.fillStyle = renderable.color;
        ctx.beginPath();
        ctx.arc(x, y, renderable.radius * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      const velocity = world.get<Velocity>(entity, Comp.Velocity);
      const tail = 0.018;
      ctx.strokeStyle = renderable.color;
      ctx.lineWidth = Math.max(1.5, renderable.radius * 1.5);
      ctx.beginPath();
      ctx.moveTo(x - (velocity?.x ?? 0) * tail, y - (velocity?.y ?? 0) * tail);
      ctx.lineTo(x, y);
      ctx.stroke();

      ctx.fillStyle = projectile.hostile ? '#d8ffe8' : '#fffbe6';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.2, renderable.radius * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawZones(world: World, run: RunState): void {
    const ctx = this.ctx;
    const zones = world.query(Comp.Zone | Comp.Transform);

    for (const entity of zones) {
      const zone = world.get<Zone>(entity, Comp.Zone);
      const transform = world.get<Transform>(entity, Comp.Transform);
      if (!zone || !transform) continue;

      const pulse = 0.92 + Math.sin(run.time * 3 + entity) * 0.06;
      const radius = zone.radius * pulse;
      const remaining = Math.max(0, zone.ttl / zone.maxTtl);

      ctx.save();
      ctx.globalAlpha = 0.12 + 0.05 * remaining;
      ctx.fillStyle = zone.color;
      ctx.beginPath();
      ctx.arc(transform.x, transform.y, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = zone.color;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(transform.x, transform.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Remaining-life arc, so the player sees when the safe window opens.
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        transform.x,
        transform.y,
        radius - 5,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * remaining,
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBossArena(world: World, run: RunState): void {
    const ctx = this.ctx;
    for (const entity of world.query(Comp.BossTag | Comp.Transform)) {
      const tag = world.get<BossTag>(entity, Comp.BossTag);
      if (!tag?.noticed) continue;
      const def = BOSS_BY_ID.get(tag.defId);
      if (!def) continue;
      const accent = def.accent;

      ctx.save();
      ctx.globalAlpha = 0.045;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(tag.arenaX, tag.arenaY, BOSS_ARENA_RADIUS, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.setLineDash([14, 12]);
      ctx.lineDashOffset = run.time * 18;
      ctx.beginPath();
      ctx.arc(tag.arenaX, tag.arenaY, BOSS_ARENA_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 3;
      for (let index = 0; index < 24; index += 1) {
        const angle = (index / 24) * Math.PI * 2;
        const inner = BOSS_ARENA_RADIUS - 9;
        const outer = BOSS_ARENA_RADIUS + 9;
        ctx.beginPath();
        ctx.moveTo(
          tag.arenaX + Math.cos(angle) * inner,
          tag.arenaY + Math.sin(angle) * inner,
        );
        ctx.lineTo(
          tag.arenaX + Math.cos(angle) * outer,
          tag.arenaY + Math.sin(angle) * outer,
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawCachePickup(
    x: number,
    y: number,
    run: RunState,
    locked: boolean,
  ): void {
    const ctx = this.ctx;
    const pulse = 1 + Math.sin(run.time * 3.5) * 0.05;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = locked ? 0.9 : 1;

    ctx.strokeStyle = locked ? '#d4553f' : '#d8a544';
    ctx.lineWidth = 2;
    if (locked) ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#1c1f1a';
    ctx.fillRect(-14, -11, 28, 22);
    ctx.strokeStyle = '#e6ddc4';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-14, -11, 28, 22);

    ctx.save();
    ctx.beginPath();
    ctx.rect(-14, -11, 28, 22);
    ctx.clip();
    ctx.strokeStyle = '#f26a2e';
    ctx.lineWidth = 4;
    for (let offset = -30; offset < 30; offset += 12) {
      ctx.beginPath();
      ctx.moveTo(offset, -14);
      ctx.lineTo(offset + 14, 14);
      ctx.stroke();
    }
    ctx.restore();

    if (locked) {
      ctx.fillStyle = '#e6ddc4';
      ctx.fillRect(-4, -3, 8, 7);
      ctx.strokeStyle = '#e6ddc4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -3, 3, Math.PI, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRareDropMarker(
    state: RareDropHudState | null,
    run: RunState,
    camX: number,
    camY: number,
    zoom: number,
  ): void {
    if (!state) return;
    const ctx = this.ctx;
    const color = state.locked ? '#d4553f' : '#d8a544';
    const sx = (state.x - camX) * zoom + this.width / 2;
    const sy = (state.y - camY) * zoom + this.height / 2;
    const margin = 64;
    const marginTop = 140;
    const pulse = 0.72 + 0.28 * Math.abs(Math.sin(run.time * 3.2));
    const name =
      this.language === 'ru'
        ? 'Кейс'
        : this.language === 'tr'
          ? 'Sandık'
          : 'Cache';
    const guardLabel =
      this.language === 'ru'
        ? 'охраняется'
        : this.language === 'tr'
          ? 'korumalı'
          : 'guarded';
    const label = state.locked
      ? `${name}: ${guardLabel} · ${this.distanceLabel(state.distance)}`
      : `${name} · ${this.distanceLabel(state.distance)}`;

    ctx.save();
    ctx.globalAlpha = pulse;

    if (
      state.locked &&
      state.guardX !== undefined &&
      state.guardY !== undefined
    ) {
      const gx = (state.guardX - camX) * zoom + this.width / 2;
      const gy = (state.guardY - camY) * zoom + this.height / 2;
      ctx.strokeStyle = 'rgba(212, 85, 63, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const onScreen =
      sx > margin &&
      sx < this.width - margin &&
      sy > marginTop &&
      sy < this.height - margin;

    if (onScreen) {
      const markerY = Math.max(marginTop, sy - 58);
      this.drawMarkerDiamond(ctx, sx, markerY, color, run.time);
      ctx.fillStyle = 'rgba(8, 12, 9, 0.82)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.font = '700 11px "IBM Plex Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const width = ctx.measureText(label).width + 16;
      ctx.fillRect(sx - width / 2, markerY + 16, width, 20);
      ctx.strokeRect(sx - width / 2, markerY + 16, width, 20);
      ctx.fillStyle = color;
      ctx.fillText(label, sx, markerY + 26);
      ctx.restore();
      return;
    }

    const centerX = this.width / 2;
    const centerY = this.height / 2;
    const dx = sx - centerX;
    const dy = sy - centerY;
    const edgeX =
      dx === 0 ? Number.POSITIVE_INFINITY : (centerX - margin) / Math.abs(dx);
    const edgeY =
      dy === 0
        ? Number.POSITIVE_INFINITY
        : (dy < 0 ? centerY - marginTop : centerY - margin) / Math.abs(dy);
    const scale = Math.min(edgeX, edgeY);
    const px = centerX + dx * scale;
    const py = centerY + dy * scale;
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-9, -10);
    ctx.lineTo(-9, 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(8, 10, 8, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.font = '700 12px "IBM Plex Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = ctx.measureText(label).width + 18;
    const labelY = py < centerY ? py + 26 : py - 26;
    ctx.fillStyle = 'rgba(8, 12, 9, 0.82)';
    ctx.fillRect(px - labelWidth / 2, labelY - 10, labelWidth, 20);
    ctx.fillStyle = color;
    ctx.fillText(label, px, labelY);
    ctx.restore();
  }

  private drawPickups(world: World, run: RunState, alpha: number): void {
    const ctx = this.ctx;

    for (const entity of world.query(Comp.Pickup | Comp.Transform | Comp.Renderable)) {
      const transform = world.get<Transform>(entity, Comp.Transform);
      const renderable = world.get<Renderable>(entity, Comp.Renderable);
      const pickup = world.get<Pickup>(entity, Comp.Pickup);
      if (!transform || !renderable || !pickup) continue;

      const x = transform.px + (transform.x - transform.px) * alpha;
      const y = transform.py + (transform.y - transform.py) * alpha;
      if (x < this.viewLeft || x > this.viewRight || y < this.viewTop || y > this.viewBottom) {
        continue;
      }

      if (pickup.kind === 'cache') {
        this.drawCachePickup(x, y, run, pickup.locked !== false);
        continue;
      }

      const pulse = 1 + Math.sin(run.time * 5 + entity * 0.7) * 0.09;
      const radius = renderable.radius * pulse;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(run.time * 1.6 + entity * 0.3);
      ctx.fillStyle = renderable.color;
      ctx.beginPath();
      ctx.moveTo(0, -radius);
      ctx.lineTo(radius, 0);
      ctx.lineTo(0, radius);
      ctx.lineTo(-radius, 0);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * Time-of-day darkness, weather tint and rain/fog particles in screen space.
   * Visibility comes from WeatherDirector and shrinks the torch radius.
   */
  /**
   * Radial darkness is rebuilt every frame because the player moves. A baked
   * radial sprite scales instead, which is much cheaper than a new gradient.
   */
  private getWeatherGlow(): HTMLCanvasElement | null {
    if (this.weatherGlow) return this.weatherGlow;
    if (typeof document === 'undefined') return null;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return null;

    const center = size / 2;
    const inner = center * 0.34;
    const gradient = context.createRadialGradient(
      center,
      center,
      inner,
      center,
      center,
      center,
    );
    gradient.addColorStop(0, 'rgba(8, 10, 8, 0)');
    gradient.addColorStop(0.65, 'rgba(8, 10, 8, 0.55)');
    gradient.addColorStop(1, 'rgba(8, 10, 8, 1)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);

    this.weatherGlow = canvas;
    return canvas;
  }

  private drawWeatherOverlay(
    world: World,
    run: RunState,
    camX: number,
    camY: number,
    zoom: number,
  ): void {
    const ctx = this.ctx;
    const visibility = Math.max(0.16, Math.min(1, run.visibility));
    const darkness = (1 - visibility) * 0.78;
    const playerTransform = world.get<Transform>(run.player, Comp.Transform);

    if (playerTransform && darkness > 0.01) {
      const px = (playerTransform.x - camX) * zoom + this.width / 2;
      const py = (playerTransform.y - camY) * zoom + this.height / 2;
      const outer =
        Math.max(this.width, this.height) * (0.38 + visibility * 0.35);
      const glow = this.getWeatherGlow();
      if (glow) {
        ctx.save();
        ctx.globalAlpha = darkness;
        ctx.drawImage(glow, px - outer, py - outer, outer * 2, outer * 2);
        ctx.restore();
      } else {
        const inner = outer * 0.34;
        const gradient = ctx.createRadialGradient(px, py, inner, px, py, outer);
        gradient.addColorStop(0, 'rgba(8, 10, 8, 0)');
        gradient.addColorStop(
          0.65,
          `rgba(8, 10, 8, ${(darkness * 0.55).toFixed(3)})`,
        );
        gradient.addColorStop(1, `rgba(8, 10, 8, ${darkness.toFixed(3)})`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }

    if (run.dayPhase === 'night') {
      ctx.fillStyle = 'rgba(18, 24, 30, 0.14)';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (run.dayPhase === 'dusk' || run.dayPhase === 'dawn') {
      ctx.fillStyle = 'rgba(92, 60, 38, 0.09)';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (run.weather === 'fog') {
      const drift = Math.sin(run.time * 0.25) * 40;
      const gradient = ctx.createLinearGradient(0, drift, 0, this.height + drift);
      gradient.addColorStop(0, 'rgba(196, 188, 168, 0.14)');
      gradient.addColorStop(0.5, 'rgba(196, 188, 168, 0.055)');
      gradient.addColorStop(1, 'rgba(196, 188, 168, 0.16)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (run.weather === 'rain' || run.weather === 'storm') {
      const baseCount = run.weather === 'storm' ? 150 : 80;
      const count =
        this.quality === 'low'
          ? Math.round(baseCount * 0.5)
          : this.quality === 'medium'
            ? Math.round(baseCount * 0.8)
            : baseCount;
      ctx.save();
      ctx.strokeStyle = 'rgba(190, 196, 184, 0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < count; i += 1) {
        const x = ((i * 97 + run.time * 260) % (this.width + 60)) - 30;
        const y = ((i * 53 + run.time * (run.weather === 'storm' ? 760 : 520)) %
          (this.height + 60)) - 30;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 9, y + 24);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (run.weather === 'storm') {
      const pulse = Math.max(0, Math.sin(run.time * 0.85 - 1.9) - 0.965) / 0.035;
      if (pulse > 0) {
        const flash = pulse * 0.16 * (this.flashReduction ? 0.3 : 1);
        ctx.fillStyle = `rgba(255, 244, 214, ${flash.toFixed(3)})`;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }
  }

  private drawClassObjects(
    ctx: CanvasRenderingContext2D,
    run: RunState,
  ): void {
    const state = run.classState;

    for (const wall of state.walls) {
      const alpha = Math.min(1, Math.max(0.25, wall.until - run.time));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#4a3d2d';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(wall.x1, wall.y1);
      ctx.lineTo(wall.x2, wall.y2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 220, 160, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    if (state.decoy) {
      const decoy = state.decoy;
      ctx.save();
      ctx.fillStyle = '#a86a72';
      ctx.beginPath();
      ctx.arc(decoy.x, decoy.y, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(230, 221, 196, 0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
      const width = 46;
      ctx.fillStyle = 'rgba(13, 17, 15, 0.86)';
      ctx.fillRect(decoy.x - width / 2, decoy.y - 28, width, 4);
      ctx.fillStyle = '#a86a72';
      ctx.fillRect(
        decoy.x - width / 2,
        decoy.y - 28,
        width * Math.max(0, decoy.hp / decoy.maxHp),
        4,
      );
      ctx.restore();
    }

    for (const turret of state.turrets) {
      ctx.save();
      ctx.fillStyle = '#3d4038';
      ctx.beginPath();
      ctx.arc(turret.x, turret.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f26a2e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(turret.x, turret.y);
      ctx.lineTo(
        turret.x + Math.cos(run.time * 1.7) * 22,
        turret.y + Math.sin(run.time * 1.7) * 22,
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawWorldEdge(
    ctx: CanvasRenderingContext2D,
    run: RunState,
  ): void {
    const edgeStart = WORLD.radius - WORLD.edgeWidth;
    const pulse = 0.5 + 0.5 * Math.sin(run.time * 2.4);
    const gradient = ctx.createRadialGradient(
      0,
      0,
      edgeStart,
      0,
      0,
      WORLD.radius + 500,
    );
    gradient.addColorStop(0, 'rgba(70, 8, 8, 0)');
    gradient.addColorStop(0.45, `rgba(95, 14, 12, ${0.1 + 0.05 * pulse})`);
    gradient.addColorStop(0.76, 'rgba(130, 20, 16, 0.36)');
    gradient.addColorStop(1, 'rgba(38, 3, 5, 0.94)');

    ctx.save();
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, WORLD.radius + 700, 0, Math.PI * 2);
    ctx.fill();

    ctx.setLineDash([22, 18]);
    ctx.lineWidth = 7;
    ctx.strokeStyle = `rgba(255, 88, 64, ${0.24 + 0.18 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, edgeStart, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = `rgba(255, 104, 72, ${0.35 + 0.35 * pulse})`;
    for (let index = 0; index < 64; index += 1) {
      const angle = (index / 64) * Math.PI * 2;
      const x = Math.cos(angle) * (edgeStart - 10);
      const y = Math.sin(angle) * (edgeStart - 10);
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawVignette(): void {
    const ctx = this.ctx;
    const centerX = this.width / 2;
    const centerY = this.height / 2;
    const inner = Math.min(this.width, this.height) * 0.32;
    const outer = Math.max(this.width, this.height) * 0.72;
    const gradient = ctx.createRadialGradient(centerX, centerY, inner, centerX, centerY, outer);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, this.width, this.height);
  }
}
