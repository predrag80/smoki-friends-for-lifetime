import "dotenv/config";

import { legacySceneCatalog, sceneCatalog, type LegacySceneDefinition, type SceneDefinition } from "@sffl/shared";

import { prisma } from "../lib/prisma.js";

type SeedScene = (SceneDefinition | LegacySceneDefinition) & { isActive: boolean };

/**
 * Idempotent seed: upserts the scene catalog and its Serbian copy. The 36 v2 scenes (V2 step 2b) are active; the
 * 15 v1 scenes stay in the database inactive so older photos keep their scene. Other locales fall back to Serbian
 * until client translations are delivered.
 */
async function seedScenes() {
  const scenes: SeedScene[] = [
    ...sceneCatalog.map((scene) => ({ ...scene, isActive: true })),
    ...legacySceneCatalog.map((scene) => ({ ...scene, isActive: false }))
  ];

  for (const scene of scenes) {
    const data = {
      territory: scene.territory,
      moment: "moment" in scene ? scene.moment : null,
      period: "period" in scene ? scene.period : null,
      sortOrder: scene.sortOrder,
      minAge: scene.minAge,
      maxAge: scene.maxAge,
      isActive: scene.isActive,
      aiPrompt: scene.prompt
    };
    await prisma.scene.upsert({ where: { id: scene.id }, create: { id: scene.id, ...data }, update: data });

    await prisma.sceneTranslation.upsert({
      where: { sceneId_locale: { sceneId: scene.id, locale: "sr" } },
      create: { sceneId: scene.id, locale: "sr", title: scene.title, description: scene.description },
      update: { title: scene.title, description: scene.description }
    });
  }

  console.log(`Seeded ${sceneCatalog.length} active and ${legacySceneCatalog.length} inactive scenes.`);
}

seedScenes()
  .catch((error) => {
    console.error("Seed failed", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
