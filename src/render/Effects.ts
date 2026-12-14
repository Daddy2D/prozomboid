/**
 * Cosmetic VFX layer. Particles and floating combat text are intentionally
 * outside the ECS: they never affect gameplay and can be capped/dropped freely.
 */
import { pixelFx } from '@/render/pixelFx';
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  size: number;
}

interface PendingDamage {
  x: number;
  y: number;
  amount: number;
  color: string;
  size: number;
  age: number;
}

interface Shockwave {
  x: number;
  y: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

const MAX_PARTICLES = 420;
const MAX_TEXTS = 40;
const MAX_SHOCKWAVES = 32;
const MAX_PENDING_DAMAGE = 80;
const DAMAGE_MERGE_WINDOW = 0.22;

export class Effects {
  private readonly particles: Particle[] = [];
  private readonly texts: FloatingText[] = [];
  private readonly shockwaves: Shockwave[] = [];
  private readonly pendingDamage = new Map<number, PendingDamage>();
  private damageNumbers = true;
  private particleDensity = 1;

  setDamageNumbers(enabled: boolean): void {
    this.damageNumbers = enabled;
    if (!enabled) {
      this.texts.length = 0;
      this.pendingDamage.clear();
    }
  }

  setParticleDensity(density: number): void {
    this.particleDensity = Math.max(0, Math.min(1, density));
  }

  clear(): void {
    this.particles.length = 0;
    this.texts.length = 0;
    this.shockwaves.length = 0;
    this.pendingDamage.clear();
    pixelFx.clear();
  }

  /** Pixel-art sprites from pixelfx; assets may still be loading, then no-op. */
  gunHit(x: number, y: number, flip = false): void {
    pixelFx.spawn('bullet-impact', x, y, 0.6, flip);
  }

  pickupBurst(x: number, y: number): void {
    pixelFx.spawn('collect-burst', x, y, 0.55);
  }

  deathPoof(x: number, y: number): void {
    pixelFx.spawn('poof', x, y, 0.6);
  }

  healBurst(x: number, y: number): void {
    pixelFx.spawn('heart-pickup', x, y, 0.7);
  }

  bigPow(x: number, y: number): void {
    pixelFx.spawn('cartoon-pow', x, y, 0.7);
  }

  update(dt: number): void {
    pixelFx.update(dt);
    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const wave = this.shockwaves[i];
      wave.life -= dt;
      if (wave.life <= 0) this.shockwaves.splice(i, 1);
    }
    const particleDamping = Math.exp(-6 * dt);
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i];
      particle.life -= dt;
      if (particle.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= particleDamping;
      particle.vy *= particleDamping;
    }

    for (let i = this.texts.length - 1; i >= 0; i -= 1) {
      const text = this.texts[i];
      text.life -= dt;
      if (text.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      text.y += text.vy * dt;
      text.vy *= Math.exp(-2 * dt);
    }

    for (const [key, pending] of this.pendingDamage) {
      pending.age += dt;
      if (pending.age < DAMAGE_MERGE_WINDOW) continue;
      this.pendingDamage.delete(key);
      this.pushDamageText(
        pending.x,
        pending.y,
        pending.amount,
        pending.color,
        pending.size,
      );
    }
  }

  hit(x: number, y: number, color: string, count = 4): void {
    const total = Math.max(1, Math.round(count * this.particleDensity));
    for (let i = 0; i < total; i += 1) {
      if (this.particles.length >= MAX_PARTICLES) return;
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 180;
      const life = 0.18 + Math.random() * 0.3;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 1.5 + Math.random() * 2.5,
        color,
      });
    }
  }

  death(x: number, y: number, color: string, count = 12): void {
    const total = Math.max(1, Math.round(count * this.particleDensity));
    for (let i = 0; i < total; i += 1) {
      if (this.particles.length >= MAX_PARTICLES) return;
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 220;
      const life = 0.3 + Math.random() * 0.45;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 2 + Math.random() * 4,
        color,
      });
    }
  }

  text(x: number, y: number, text: string, color: string, size = 13): void {
    if (this.texts.length >= MAX_TEXTS) this.texts.shift();
    const life = 0.55 + Math.min(0.35, size / 60);
    this.texts.push({ x, y, vy: -46, life, maxLife: life, text, color, size });
  }

  /** Damage-only floating text, controlled by the accessibility setting. */
  damageText(
    x: number,
    y: number,
    text: string,
    color: string,
    size = 12,
  ): void {
    if (!this.damageNumbers) return;
    this.text(x, y, text, color, size);
  }

  /**
   * Aggregates rapid hits on the same target into one floating number.
   * Passing no key keeps immediate text for one-off events such as player hurt.
   */
  damageNumber(
    x: number,
    y: number,
    amount: number,
    color: string,
    size = 12,
    key?: number,
  ): void {
    if (!this.damageNumbers || amount <= 0) return;

    if (key === undefined) {
      this.pushDamageText(x, y, amount, color, size);
      return;
    }

    const existing = this.pendingDamage.get(key);
    if (existing) {
      existing.amount += amount;
      existing.x = x;
      existing.y = y;
      existing.size = Math.max(existing.size, size);
      return;
    }

    if (this.pendingDamage.size >= MAX_PENDING_DAMAGE) {
      const oldestKey = this.pendingDamage.keys().next().value;
      if (oldestKey !== undefined) {
        const oldest = this.pendingDamage.get(oldestKey);
        this.pendingDamage.delete(oldestKey);
        if (oldest) {
          this.pushDamageText(
            oldest.x,
            oldest.y,
            oldest.amount,
            oldest.color,
            oldest.size,
          );
        }
      }
    }

    this.pendingDamage.set(key, { x, y, amount, color, size, age: 0 });
  }

  /** Read-only view used by tests and diagnostics. */
  textSnapshot(): ReadonlyArray<Readonly<FloatingText>> {
    return this.texts;
  }

  private pushDamageText(
    x: number,
    y: number,
    amount: number,
    color: string,
    size: number,
  ): void {
    if (this.texts.length >= MAX_TEXTS && amount < 5) return;
    this.text(x, y, String(Math.max(1, Math.round(amount))), color, size);
  }

  /** Expanding ring for boss slams, explosions and stomps. */
  shockwave(
    x: number,
    y: number,
    maxRadius: number,
    color: string,
    life = 0.5,
    width = 4,
  ): void {
    if (this.shockwaves.length >= MAX_SHOCKWAVES) this.shockwaves.shift();
    this.shockwaves.push({
      x,
      y,
      maxRadius,
      life,
      maxLife: life,
      color,
      width,
    });
  }

  /** World-space pass: rings, particles and pixel sprites go to the low-res buffer. */
  drawWorld(ctx: CanvasRenderingContext2D): void {
    for (const wave of this.shockwaves) {
      const progress = 1 - Math.max(0, wave.life / wave.maxLife);
      const radius = Math.max(4, wave.maxRadius * (0.12 + progress * 0.88));
      const alpha = Math.max(0, wave.life / wave.maxLife);
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = wave.color;
      ctx.lineWidth = wave.width;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const particle of this.particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sprite effects sit over particles but under damage text.
    ctx.globalAlpha = 1;
    pixelFx.draw(ctx);
  }

  /** Crisp pass: damage numbers stay readable above the pixelated world. */
  drawText(ctx: CanvasRenderingContext2D): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const text of this.texts) {
      const alpha = Math.max(0, text.life / text.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${text.size}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(4, 8, 5, 0.85)';
      ctx.strokeText(text.text, text.x, text.y);
      ctx.fillStyle = text.color;
      ctx.fillText(text.text, text.x, text.y);
    }
    ctx.globalAlpha = 1;
  }
}
