// Collects German texts from txt("..."), txtStatic("...") and markText("...") and writes
// src/i18n/messages/de/auto-shared.json. Usage: node scripts/i18n-extract.mjs [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { areaOf, listSourceFiles, REPO_ROOT } from "./lib/i18n-areas.mjs";
import { textKey } from "./lib/i18n-text-key.mjs";

const MARKER_FUNCTIONS = new Set(["txt", "txtStatic", "markText"]);
const AREAS = ["shared"];

function collectTexts(relativePath) {
  const source = readFileSync(join(REPO_ROOT, relativePath), "utf8");
  if (!/\b(txt|txtStatic|markText)\(/.test(source)) return [];
  const kind = relativePath.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(relativePath, source, ts.ScriptTarget.Latest, true, kind);
  const texts = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const [first] = node.arguments;
      if (
        MARKER_FUNCTIONS.has(node.expression.text) &&
        first &&
        (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))
      ) {
        texts.push(first.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return texts;
}

const catalogs = Object.fromEntries(AREAS.map((area) => [area, {}]));
const owner = new Map();
for (const relativePath of listSourceFiles()) {
  for (const text of collectTexts(relativePath)) {
    const key = textKey(text);
    const existing = owner.get(key);
    if (existing && existing.text !== text) throw new Error(`Schlüsselkollision: "${text}" und "${existing.text}"`);
    if (existing) continue;
    const area = areaOf(relativePath);
    owner.set(key, { text, area });
    catalogs[area][key] = text;
  }
}

const checkOnly = process.argv.includes("--check");
let outdated = false;
for (const area of AREAS) {
  const target = join(REPO_ROOT, `src/i18n/messages/de/auto-${area}.json`);
  const sorted = Object.fromEntries(Object.entries(catalogs[area]).sort(([a], [b]) => a.localeCompare(b)));
  const next = `${JSON.stringify(sorted, null, 2)}\n`;
  if (checkOnly) {
    let current = "";
    try {
      current = readFileSync(target, "utf8");
    } catch {
      /* missing */
    }
    if (current !== next) outdated = true;
  } else {
    writeFileSync(target, next);
  }
  console.log(`auto-${area}: ${Object.keys(sorted).length} Texte`);
}
if (checkOnly && outdated) {
  console.error("Kataloge sind veraltet. Bitte `pnpm i18n:extract` ausführen.");
  process.exit(1);
}
