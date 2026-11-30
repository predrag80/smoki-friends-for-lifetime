import { momentOfScene, type LifePeriod, type SmokiMoment } from "@sffl/shared";

/**
 * Placeholder illustrations from the V2 prototype (fictional people, concept images). They show what a moment looks
 * like before the user's own photos exist; they are never presented as the user's result.
 */
const momentKey: Record<SmokiMoment, string> = {
  MOVIE: "movie",
  MUSIC: "music",
  GAMING: "gaming",
  CHEERING: "match",
  SURPRISE: "surprise"
};

const periodKey: Record<LifePeriod, string> = {
  YESTERDAY: "past",
  TODAY: "today",
  SOMEDAY: "future"
};

export function momentImage(moment: SmokiMoment): string {
  return `/placeholders/moments/${momentKey[moment]}.webp`;
}

export function momentFrameImage(moment: SmokiMoment, period: LifePeriod): string {
  return `/placeholders/frames/${momentKey[moment]}-${periodKey[period]}.webp`;
}

/** Example frame for a scene: the moment it belongs to, or the surprise examples for other scenes. */
export function sceneFrameImage(sceneId: string, period: LifePeriod): string {
  return momentFrameImage(momentOfScene(sceneId, period) ?? "SURPRISE", period);
}
