import { describe, expect, it } from 'vitest';
import { audioAssetMode } from '@/core/audio/audioMode';

describe('audioAssetMode', () => {
  it('по умолчанию играет файлы', () => {
    expect(audioAssetMode({})).toBe('files');
  });

  it('переключается в процедурный режим переменной сборки', () => {
    expect(audioAssetMode({ VITE_AUDIO_MODE: 'procedural' })).toBe('procedural');
  });

  it('неизвестное значение остаётся файловым', () => {
    expect(audioAssetMode({ VITE_AUDIO_MODE: 'anything' })).toBe('files');
  });
});
