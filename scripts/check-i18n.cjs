/**
 * Fails when the Italian and English translation files drift apart.
 *
 * New screens must ship both languages; this keeps a missing key from
 * silently falling back to the raw key at runtime.
 *
 * Usage: node scripts/check-i18n.cjs
 */
const fs = require("fs");
const path = require("path");

const dir = path.join(process.cwd(), "src/assets/i18n");

/**
 * Flatten { "A": { "B": "x" } } to { "A.B": "x" } and arrays to indexed paths
 * such as "GUIDE.DASHBOARD.STEPS[0]". Indexing arrays lets the locale parity
 * check detect a step that exists in one language but not the other.
 */
function flatten(value, prefix = "", out = new Map()) {
  if (Array.isArray(value)) {
    value.forEach((child, index) => {
      flatten(child, `${prefix}[${index}]`, out);
    });
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out.set(prefix, value);
  }
  return out;
}

function read(locale) {
  const file = path.join(dir, `${locale}.json`);
  if (!fs.existsSync(file)) {
    console.error(`Missing translation file: ${file}`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function load(locale) {
  return flatten(read(locale));
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

const GUIDE_METADATA_KEYS = [
  "BUTTON",
  "STEPS_TITLE",
  "TIPS_TITLE",
  "FIELDS_TITLE",
  "ROLES_TITLE",
  "DATA_TITLE",
];

/**
 * The guide copy uses arrays, so validate the page-guide shape explicitly
 * instead of relying only on key parity.
 */
function validateGuideShape(guide, locale, problems) {
  if (!guide || typeof guide !== "object" || Array.isArray(guide)) {
    problems.push(`${locale}: missing GUIDE object`);
    return;
  }

  for (const key of GUIDE_METADATA_KEYS) {
    if (!isNonEmptyString(guide[key])) {
      problems.push(`${locale}: GUIDE.${key} must be a non-empty string`);
    }
  }

  for (const [section, copy] of Object.entries(guide)) {
    // Shared labels are strings at GUIDE level; page blocks are objects.
    // Treating any string as metadata keeps this future-proof for new labels.
    if (typeof copy === "string") continue;

    const pathName = `GUIDE.${section}`;
    if (!copy || typeof copy !== "object" || Array.isArray(copy)) {
      problems.push(`${locale}: ${pathName} must be an object`);
      continue;
    }
    for (const field of ["TITLE", "INTRO"]) {
      if (!isNonEmptyString(copy[field])) {
        problems.push(
          `${locale}: ${pathName}.${field} must be a non-empty string`,
        );
      }
    }
    for (const field of ["FIELDS", "ROLES", "DATA", "STEPS", "TIPS"]) {
      if (!Array.isArray(copy[field]) || copy[field].length === 0) {
        problems.push(
          `${locale}: ${pathName}.${field} must be a non-empty array`,
        );
        continue;
      }
      copy[field].forEach((entry, index) => {
        if (!isNonEmptyString(entry)) {
          problems.push(
            `${locale}: ${pathName}.${field}[${index}] must be a non-empty string`,
          );
        }
      });
    }
  }
}

const itJson = read("it");
const enJson = read("en");
const it = flatten(itJson);
const en = flatten(enJson);
const guideShapeProblems = [];
validateGuideShape(itJson.GUIDE, "it", guideShapeProblems);
validateGuideShape(enJson.GUIDE, "en", guideShapeProblems);

const missingInEn = [...it.keys()].filter((key) => !en.has(key)).sort();
const missingInIt = [...en.keys()].filter((key) => !it.has(key)).sort();

// Static usage scan: the parity check alone missed raw keys that were used in
// components but absent from both files (IOFC.SAVE_DEFAULT, ...). Match only
// the literal-key patterns the app uses, not every dotted identifier.
const sourceRoot = path.join(process.cwd(), "src");
const usage = new Set();
const keyPattern = /[A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)+/;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(file);
      continue;
    }
    if (!/\.(ts|html)$/.test(entry.name)) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(
      /['"]([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)+)['"]\s*\|\s*translate/g,
    )) {
      usage.add(match[1]);
    }
    for (const match of text.matchAll(
      /translate\.(?:instant|get|stream)\(\s*['"]([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)+)['"]/g,
    )) {
      usage.add(match[1]);
    }
  }
}
walk(sourceRoot);

const missingUsage = [...usage].filter(
  (key) => !it.has(key) || !en.has(key),
).sort();

if (
  missingInEn.length === 0 &&
  missingInIt.length === 0 &&
  missingUsage.length === 0 &&
  guideShapeProblems.length === 0
) {
  console.log(
    `i18n OK: ${it.size} keys in both it.json and en.json (${usage.size} used keys checked)`,
  );
  process.exit(0);
}

if (missingInEn.length) {
  console.error(`Keys present in it.json but missing from en.json:`);
  for (const key of missingInEn) console.error(`  - ${key}`);
}
if (missingInIt.length) {
  console.error(`Keys present in en.json but missing from it.json:`);
  for (const key of missingInIt) console.error(`  - ${key}`);
}
if (missingUsage.length) {
  console.error(`Keys used in src but missing from a translation file:`);
  for (const key of missingUsage) console.error(`  - ${key}`);
}
if (guideShapeProblems.length) {
  console.error(`Guide copy is incomplete or malformed:`);
  for (const problem of guideShapeProblems) console.error(`  - ${problem}`);
}
process.exit(1);
