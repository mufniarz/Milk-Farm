import { applyScenarioToFeedEntries, applyScenarioToTargets, resolveScenarioBaseLines, isScenarioDiverged } from './scenario-apply';

describe('scenario apply', () => {
  it('applies absolute price and inclusion replacements', () => {
    const entries = [
      { feed: { id: 'soy', pricePerKg: 0.49 }, kgAsFed: 3.5 },
      { feed: { id: 'maize', pricePerKg: 0.07 }, kgAsFed: 20 },
    ];
    const out = applyScenarioToFeedEntries(entries, {
      feedPrices: { soy: 0.539 },
      inclusions: { maize: 22 },
    });
    expect(out[0].feed.pricePerKg).toBe(0.539);
    expect(out[0].kgAsFed).toBe(3.5);
    expect(out[1].feed.pricePerKg).toBe(0.07);
    expect(out[1].kgAsFed).toBe(22);
  });

  it('applies only saved target replacements and keeps other targets', () => {
    const targets = [
      { nutrientCode: 'aNDF', minValue: 28, maxValue: 34, source: 'reference' },
      { nutrientCode: 'ADF', minValue: 18, maxValue: 22, source: 'reference' },
    ] as any;
    const out = applyScenarioToTargets(targets, {
      targetOverrides: { aNDF: { min: 34, max: 34 } },
    });
    expect(out[0].minValue).toBe(34);
    expect(out[0].source).toBe('override');
    expect(out[1].minValue).toBe(18);
  });
});

describe('isScenarioDiverged', () => {
  const snapshot = {
    totalCost: 10,
    totalDM: 20,
    totalAsFed: 40,
    nutrients: { proteina: 15 },
    targets: [{ nutrientCode: 'aNDF', minValue: 28, maxValue: 34 }],
  };
  const targets = [{ nutrientCode: 'aNDF', minValue: 28, maxValue: 34 }];

  it('is not diverged when the recomputed result and targets match', () => {
    expect(isScenarioDiverged({ totalCost: 10, totalDM: 20, totalAsFed: 40, nutrients: { proteina: 15 } }, targets, snapshot)).toBeFalse();
  });
  it('diverges on a non-overridden input result change', () => {
    expect(isScenarioDiverged({ totalCost: 10, totalDM: 20, totalAsFed: 40, nutrients: { proteina: 14 } }, targets, snapshot)).toBeTrue();
  });
  it('diverges when an effective target differs from the saved target', () => {
    expect(isScenarioDiverged({ totalCost: 10, totalDM: 20, totalAsFed: 40, nutrients: { proteina: 15 } }, [{ nutrientCode: 'aNDF', minValue: 30, maxValue: 34 }], snapshot)).toBeTrue();
  });
});

describe('resolveScenarioBaseLines', () => {
  it('uses current recipe feeds for saved-recipe scenarios', async () => {
    const lines = await resolveScenarioBaseLines(
      { baseSource: 'saved-recipe', baseRecipeId: 'r1' },
      async () => ({ feeds: [{ feedId: 'maize', kgAsFed: 22 }] }),
    );
    expect(lines).toEqual([{ feedId: 'maize', kgAsFed: 22 }]);
  });
  it('returns builder snapshot lines unchanged', async () => {
    const lines = await resolveScenarioBaseLines(
      { baseSource: 'builder', baseLines: [{ feedId: 'x', kgAsFed: 2 }] },
      async () => { throw new Error('should not be called'); },
    );
    expect(lines).toEqual([{ feedId: 'x', kgAsFed: 2 }]);
  });
  it('returns undefined for a missing recipe without throwing', async () => {
    const lines = await resolveScenarioBaseLines(
      { baseSource: 'saved-recipe', baseRecipeId: 'missing' },
      async () => null,
    );
    expect(lines).toBeUndefined();
  });
  it('returns undefined when recipe lookup rejects', async () => {
    const lines = await resolveScenarioBaseLines(
      { baseSource: 'saved-recipe', baseRecipeId: 'missing' },
      async () => { throw new Error('not found'); },
    );
    expect(lines).toBeUndefined();
  });
});
