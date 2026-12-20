import { ScenarioChanges } from '../models/scenario.model';
import { EffectiveNutrientTarget } from '../models/nutrient.model';

/** Apply saved scenario replacements to the formulator's feed entries. */
export function applyScenarioToFeedEntries<T extends {
  feed: { id?: string; pricePerKg: number };
  kgAsFed: number;
}>(entries: T[], changes: ScenarioChanges | undefined): T[] {
  const prices = changes?.feedPrices ?? {};
  const inclusions = changes?.inclusions ?? {};
  return entries.map((entry) => {
    const id = entry.feed.id ?? '';
    const price = prices[id];
    const kg = inclusions[id];
    return {
      ...entry,
      feed: price === undefined ? entry.feed : { ...entry.feed, pricePerKg: price },
      kgAsFed: kg === undefined ? entry.kgAsFed : kg,
    };
  });
}

/** Scenario target bounds win only for codes the scenario saved. */
export function applyScenarioToTargets(
  targets: EffectiveNutrientTarget[],
  changes: ScenarioChanges | undefined,
): EffectiveNutrientTarget[] {
  const overrides = changes?.targetOverrides ?? {};
  return targets.map((target) => {
    const override = overrides[target.nutrientCode];
    return override
      ? { ...target, minValue: override.min, maxValue: override.max, source: 'override' }
      : target;
  });
}

/** Compare a fresh calculation (and its target bounds) with the saved snapshot. */
export function isScenarioDiverged(
  result: any,
  effectiveTargets: any[],
  snapshot: any,
): boolean {
  const saved = snapshot ?? {};
  if (
    Math.abs(Number(result?.totalCost ?? 0) - Number(saved.totalCost ?? 0)) > 0.0005 ||
    Math.abs(Number(result?.totalDM ?? 0) - Number(saved.totalDM ?? 0)) > 0.0005 ||
    Math.abs(Number(result?.totalAsFed ?? 0) - Number(saved.totalAsFed ?? 0)) > 0.0005
  ) {
    return true;
  }
  const nutrients = saved.nutrients ?? {};
  for (const [code, value] of Object.entries(nutrients)) {
    if (
      Math.abs(Number(result?.nutrients?.[code] ?? 0) - Number(value ?? 0)) > 0.0005
    ) {
      return true;
    }
  }
  const savedTargets = saved.targets ?? [];
  for (const target of effectiveTargets ?? []) {
    const match = savedTargets.find(
      (entry: any) => entry.nutrientCode === target.nutrientCode,
    );
    if (!match) continue;
    if (
      Math.abs(Number(target.minValue ?? 0) - Number(match.minValue ?? 0)) > 1e-6 ||
      Math.abs(Number(target.maxValue ?? 0) - Number(match.maxValue ?? 0)) > 1e-6
    ) {
      return true;
    }
  }
  return false;
}

/** Resolve the current base lines for a scenario (saved recipe or builder snapshot). */
export async function resolveScenarioBaseLines(
  row: { baseSource: string; baseRecipeId?: string | null; baseLines?: { feedId: string; kgAsFed: number }[] },
  getRecipe: (id: string) => Promise<{ feeds?: { feedId: string; kgAsFed: number }[] } | null>,
): Promise<{ feedId: string; kgAsFed: number }[] | undefined> {
  if (row.baseSource === 'builder') return row.baseLines;
  if (!row.baseRecipeId) return undefined;
  try {
    const recipe = await getRecipe(row.baseRecipeId);
    return recipe?.feeds?.length
      ? recipe.feeds.map((feed) => ({ feedId: feed.feedId, kgAsFed: feed.kgAsFed }))
      : undefined;
  } catch {
    return undefined;
  }
}
