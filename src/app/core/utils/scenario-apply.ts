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
