import { Feed } from '../models/feed.model';

export interface FeedNutrientField {
  code: string;
  labelIt: string;
  labelEn: string;
  unit: string;
}

/** Measured nutrients stored on a feed (source spreadsheet columns). */
export const MEASURED_FEED_NUTRIENTS: FeedNutrientField[] = [
  { code: 'proteina', labelIt: 'Proteina Grezza', labelEn: 'Crude Protein', unit: '% SS' },
  { code: 'ee', labelIt: 'Estratto Etereo', labelEn: 'Ether Extract', unit: '% SS' },
  { code: 'amido', labelIt: 'Amido', labelEn: 'Starch', unit: '% SS' },
  { code: 'zuccheri', labelIt: 'Zuccheri', labelEn: 'Sugars', unit: '% SS' },
  { code: 'ceneri', labelIt: 'Ceneri', labelEn: 'Ash', unit: '% SS' },
  { code: 'aNDF', labelIt: 'aNDFom', labelEn: 'aNDFom', unit: '% SS' },
  { code: 'uNDF', labelIt: 'uNDFom', labelEn: 'uNDFom', unit: '% SS' },
  { code: 'ADF', labelIt: 'ADF', labelEn: 'ADF', unit: '% SS' },
  { code: 'ADL', labelIt: 'ADL (Lignina)', labelEn: 'ADL (Lignin)', unit: '% SS' },
];

export interface FeedNutrientRow extends FeedNutrientField {
  value: number | null;
  derived: boolean;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Read-only feed analysis: measured values plus derived fibre/carbohydrate values. */
export function buildFeedNutrientRows(feed: Feed): FeedNutrientRow[] {
  const n = feed.nutrients ?? {};
  const protein = numberOrNull(n['proteina']);
  const fat = numberOrNull(n['ee']);
  const ash = numberOrNull(n['ceneri']);
  const aNDF = numberOrNull(n['aNDF']);
  const uNDF = numberOrNull(n['uNDF']);
  const ADF = numberOrNull(n['ADF']);
  const starch = numberOrNull(n['amido']);
  const sugars = numberOrNull(n['zuccheri']);

  const nfc =
    protein !== null && fat !== null && ash !== null && aNDF !== null
      ? 100 - (protein + fat + ash + aNDF)
      : null;
  const pectins =
    nfc !== null && starch !== null && sugars !== null
      ? nfc - starch - sugars
      : null;
  const hemicellulose =
    aNDF !== null && ADF !== null ? aNDF - ADF : null;

  const measured = MEASURED_FEED_NUTRIENTS.map((field) => ({
    ...field,
    value: numberOrNull(n[field.code]),
    derived: false,
  }));

  return [
    ...measured,
    { code: 'NFC', labelIt: 'NFC', labelEn: 'NFC', unit: '% SS', value: nfc, derived: true },
    { code: 'pectine', labelIt: 'Pectine', labelEn: 'Pectins', unit: '% SS', value: pectins, derived: true },
    { code: 'emicellulosa', labelIt: 'Emicellulosa', labelEn: 'Hemicellulose', unit: '% SS', value: hemicellulose, derived: true },
    {
      code: 'ADF_aNDF',
      labelIt: 'ADF/aNDFom',
      labelEn: 'ADF/aNDFom',
      unit: '%',
      value: aNDF !== null && ADF !== null && aNDF > 0 ? (ADF / aNDF) * 100 : null,
      derived: true,
    },
    {
      code: 'uNDF_aNDF',
      labelIt: 'uNDFom/aNDFom',
      labelEn: 'uNDFom/aNDFom',
      unit: '%',
      value: aNDF !== null && uNDF !== null && aNDF > 0 ? (uNDF / aNDF) * 100 : null,
      derived: true,
    },
  ];
}

export function feedNutrientLabel(field: FeedNutrientField, lang: string): string {
  return lang === 'it' ? field.labelIt : field.labelEn;
}
