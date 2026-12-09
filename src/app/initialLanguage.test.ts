import { describe, expect, it } from 'vitest';
import { initialLanguage } from '@/app/initialLanguage';

describe('initialLanguage', () => {
  it('на первом запуске берёт язык площадки', () => {
    expect(initialLanguage(false, 'ru', 'en')).toBe('en');
  });

  it('сохранённый выбор игрока не перетирается', () => {
    expect(initialLanguage(true, 'tr', 'en')).toBe('tr');
    expect(initialLanguage(true, 'en', 'ru')).toBe('en');
  });
});
