/**
 * Optional platform services used by Yandex Games. The local web build gets
 * no-op implementations; the Yandex adapter can replace them later without
 * touching gameplay or UI.
 */
export interface PlatformAchievementService {
  unlock(id: string): void;
}

export interface PlatformLeaderboardService {
  submit(id: string, score: number): void;
}

export interface PlatformCloudService {
  load(): Promise<string | null>;
  save(data: string): Promise<void>;
}

export interface PlatformServices {
  achievements: PlatformAchievementService;
  leaderboards: PlatformLeaderboardService;
  cloud: PlatformCloudService;
}

export function noopPlatformServices(): PlatformServices {
  return {
    achievements: { unlock: () => {} },
    leaderboards: { submit: () => {} },
    cloud: {
      load: async () => null,
      save: async () => {},
    },
  };
}
