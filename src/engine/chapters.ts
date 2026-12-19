import type { HunterRole } from "./ghostAI.ts";

export type ChapterId = "ch1" | "ch2" | "ch3" | "ch4" | "ch5";
export type ChapterGhostFocus = HunterRole | "boss";

export type ChapterDefinition = {
  id: ChapterId;
  number: 1 | 2 | 3 | 4 | 5;
  title: string;
  subtitle: string;
  ghostFocus: ChapterGhostFocus;
  allowedRoles: readonly HunterRole[];
  seed: string;
  difficulty: "easy" | "medium" | "hard";
  targetSignals: number;
  maxEchoes: number;
  echoInterval: number;
  initialShields: number;
  maxShields: number;
  initialRewinds: number;
  enableRead: boolean;
  enableMonoliths: boolean;
  description: string;
  tip: string;
  rewardLabel: string;
};

export const CHAPTERS: readonly ChapterDefinition[] = [
  {
    id: "ch1",
    number: 1,
    title: "Shadow on Your Trail",
    subtitle: "Chapter 1 · The Stalker",
    ghostFocus: "stalker",
    allowedRoles: ["stalker"],
    seed: "chapter-1-stalker",
    difficulty: "easy",
    targetSignals: 4,
    maxEchoes: 1,
    echoInterval: 6,
    initialShields: 2,
    maxShields: 2,
    initialRewinds: 2,
    enableRead: false,
    enableMonoliths: false,
    description:
      "Meet the Stalker — a persistent shadow that cuts across your loop. Collect 4 gems.",
    tip: "Watch its dashed arrow and tap Pulse (Space) to make it overshoot your lane.",
    rewardLabel: "Unlocks Prism Sigil",
  },
  {
    id: "ch2",
    number: 2,
    title: "Ambush Ahead",
    subtitle: "Chapter 2 · The Interceptor",
    ghostFocus: "interceptor",
    allowedRoles: ["interceptor"],
    seed: "chapter-2-interceptor",
    difficulty: "medium",
    targetSignals: 4,
    maxEchoes: 1,
    echoInterval: 6,
    initialShields: 2,
    maxShields: 2,
    initialRewinds: 2,
    enableRead: false,
    enableMonoliths: false,
    description:
      "Meet the Interceptor — guards gems and glows amber before surging 2 tiles. Collect 4 gems.",
    tip: "Check the double-dot telegraph before stepping beside a charged Interceptor.",
    rewardLabel: "Advances Violet Aura",
  },
  {
    id: "ch3",
    number: 3,
    title: "Closing Exits",
    subtitle: "Chapter 3 · The Herder",
    ghostFocus: "herder",
    allowedRoles: ["herder"],
    seed: "chapter-3-herder",
    difficulty: "medium",
    targetSignals: 5,
    maxEchoes: 2,
    echoInterval: 6,
    initialShields: 2,
    maxShields: 2,
    initialRewinds: 1,
    enableRead: false,
    enableMonoliths: false,
    description:
      "Meet the Herder — flanks opposite your escape routes to box you into corners. Collect 5 gems.",
    tip: "Rotate back through the center early so all four exits stay open.",
    rewardLabel: "Unlocks Violet Aura",
  },
  {
    id: "ch4",
    number: 4,
    title: "Mind Reader",
    subtitle: "Chapter 4 · The Predictor",
    ghostFocus: "predictor",
    allowedRoles: ["predictor"],
    seed: "chapter-4-predictor",
    difficulty: "medium",
    targetSignals: 5,
    maxEchoes: 1,
    echoInterval: 6,
    initialShields: 2,
    maxShields: 2,
    initialRewinds: 1,
    enableRead: true,
    enableMonoliths: false,
    description:
      "Meet the Predictor — warns 1 turn ahead and locks The Read on your favorite habit. Collect 5 gems.",
    tip: "When READ NEXT TURN flashes, break your pattern or Pulse to score an Outsmart bonus.",
    rewardLabel: "Unlocks Final Boss",
  },
  {
    id: "ch5",
    number: 5,
    title: "The Echo Squad",
    subtitle: "Chapter 5 Boss · Full Squad + The Read",
    ghostFocus: "boss",
    allowedRoles: ["predictor", "interceptor", "herder", "stalker"],
    seed: "chapter-5-boss",
    difficulty: "hard",
    targetSignals: 6,
    maxEchoes: 4,
    echoInterval: 5,
    initialShields: 1,
    maxShields: 2,
    initialRewinds: 1,
    enableRead: true,
    enableMonoliths: true,
    description:
      "Face the complete Ghost Squad — Stalker, Interceptor, Herder, Predictor, Monoliths, and The Read. Collect 6 gems.",
    tip: "Graze to build Pot and Shields, grab Prisms to dissolve a hunter, and keep your habits unpredictable.",
    rewardLabel: "Unlocks Crown Sigil, Solar Aurora Theme & Advanced Lab",
  },
];

export function isChapterId(value: unknown): value is ChapterId {
  return (
    value === "ch1" || value === "ch2" || value === "ch3" || value === "ch4" || value === "ch5"
  );
}

export function getChapterById(id?: string | null): ChapterDefinition {
  const match = CHAPTERS.find((c) => c.id === id);
  return match ?? CHAPTERS[0]!;
}

export function getChapterFromSeed(seed: string): ChapterDefinition | null {
  return CHAPTERS.find((c) => c.seed === seed) ?? null;
}

export function getNextChapterId(id: ChapterId): ChapterId | null {
  const idx = CHAPTERS.findIndex((c) => c.id === id);
  if (idx < 0 || idx >= CHAPTERS.length - 1) return null;
  return CHAPTERS[idx + 1]?.id ?? null;
}

export function selectChapterSpawnRole(
  chapter: ChapterDefinition,
  existingRoles: readonly HunterRole[],
  spawnCount: number,
): HunterRole {
  if (chapter.allowedRoles.length <= 1) {
    return chapter.allowedRoles[0] ?? "stalker";
  }
  for (const role of chapter.allowedRoles) {
    if (!existingRoles.includes(role)) {
      return role;
    }
  }
  return chapter.allowedRoles[Math.max(0, spawnCount - 1) % chapter.allowedRoles.length]!;
}
