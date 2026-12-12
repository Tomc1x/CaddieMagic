import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fr } from "@/i18n/fr";

const root = join(import.meta.dirname, "..");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "test" ? [] : files(p);
    return /\.(ts|tsx)$/.test(f) && !/\.test\.|fr\.ts$/.test(f) ? [p] : [];
  });
}

describe("traductions françaises", () => {
  const keys = new Set<string>();
  const re = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
  for (const f of files(root)) {
    const src = readFileSync(f, "utf-8");
    for (const m of src.matchAll(re)) keys.add(m[1].replace(/\\"/g, '"'));
  }

  it("a trouvé les chaînes du code (garde-fou du test lui-même)", () => {
    expect(keys.size).toBeGreaterThan(300);
  });

  it("traduit chaque texte affiché via t(\"…\")", () => {
    const missing = [...keys].filter((k) => !(k in fr));
    expect(missing).toEqual([]);
  });

  it("n'a pas de traduction vide", () => {
    expect(Object.entries(fr).filter(([, v]) => !v.trim())).toEqual([]);
  });

  it("garde les variables {{…}} identiques entre l'anglais et le français", () => {
    const vars = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");
    const bad = Object.entries(fr).filter(([k, v]) => vars(k) !== vars(v)).map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
