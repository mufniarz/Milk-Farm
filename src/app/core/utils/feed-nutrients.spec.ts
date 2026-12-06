import { buildFeedNutrientRows } from './feed-nutrients';
import { Feed } from '../models/feed.model';

function feed(nutrients: Record<string, number>): Feed {
  return {
    name: 'Test feed', category: 'forage', pricePerKg: 0.2,
    moisturePct: 50, isAvailable: true, farmId: 'f1', nutrients,
  };
}

describe('buildFeedNutrientRows', () => {
  it('computes derived values from measured nutrients', () => {
    const rows = buildFeedNutrientRows(feed({
      proteina: 10, ee: 2, ceneri: 6, aNDF: 40, uNDF: 10, ADF: 25,
      amido: 20, zuccheri: 2, ADL: 3,
    }));
    const byCode = Object.fromEntries(rows.map((row) => [row.code, row.value]));
    expect(byCode['NFC']).toBeCloseTo(42, 6);
    expect(byCode['pectine']).toBeCloseTo(20, 6);
    expect(byCode['emicellulosa']).toBeCloseTo(15, 6);
    expect(byCode['ADF_aNDF']).toBeCloseTo(62.5, 6);
    expect(byCode['uNDF_aNDF']).toBeCloseTo(25, 6);
  });

  it('leaves derived values null when inputs are missing', () => {
    const rows = buildFeedNutrientRows(feed({ proteina: 10 }));
    const byCode = Object.fromEntries(rows.map((row) => [row.code, row.value]));
    expect(byCode['NFC']).toBeNull();
    expect(byCode['ADF_aNDF']).toBeNull();
  });

  it('distinguishes missing from zero', () => {
    const rows = buildFeedNutrientRows(feed({ proteina: 0 }));
    const protein = rows.find((row) => row.code === 'proteina');
    const starch = rows.find((row) => row.code === 'amido');
    expect(protein?.value).toBe(0);
    expect(starch?.value).toBeNull();
  });
});
