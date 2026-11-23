import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings';

describe('normalizeSettings', () => {
  it('defaults graphics quality to high for old saves', () => {
    expect(normalizeSettings({}).quality).toBe('high');
    expect(DEFAULT_SETTINGS.quality).toBe('high');
  });

  it('keeps known quality presets and rejects unknown values', () => {
    expect(normalizeSettings({ quality: 'low' }).quality).toBe('low');
    expect(normalizeSettings({ quality: 'medium' }).quality).toBe('medium');
    expect(normalizeSettings({ quality: 'high' }).quality).toBe('high');
    expect(normalizeSettings({ quality: 'ultra' }).quality).toBe('high');
  });
});
