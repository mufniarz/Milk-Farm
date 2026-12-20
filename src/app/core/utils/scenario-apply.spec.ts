import { applyScenarioToFeedEntries, applyScenarioToTargets } from './scenario-apply';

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
