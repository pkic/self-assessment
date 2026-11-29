// Gate 7: scoring oracle. For each scenario the widget's overall, per-module
// and per-category results (raw and floored) must match the golden table AND
// an independent recomputation written here from the published rules: a
// category is the weight-averaged level of its assessed in-scope
// requirements (else its self-declared level); Not Assessed and Not
// Applicable categories are left out of module and overall averages; display
// levels are floored. No extension is involved.
import type { ProgressData, RequirementProgress } from "../types/types";
import { calculateEffectiveCategoryLevel } from "../utils/effectiveLevel";
import {
  calculateModuleMaturityLevels,
  calculateModuleMaturityRaw,
  calculateOverallMaturityLevel,
  calculateOverallMaturityRaw,
} from "../assessment-engine/methodologies/weightedMaturity";
import { expectGolden, fixtures, modelData } from "./harness";

type Progress = Record<string, ProgressData>;
type ReqProgress = Record<string, RequirementProgress>;
interface Scenario {
  progress: Progress;
  requirementProgress: ReqProgress;
}

const modules = modelData.modules;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The full fixture with scope and gaps cut into it: every 4th requirement
 *  out of scope, every 5th unrated, one category explicitly Not Applicable,
 *  one with all requirements out of scope, one with no requirement rated. */
const edgeCases = (): Scenario => {
  const progress = clone(fixtures.full.progress);
  const requirementProgress = clone(fixtures.full.requirementProgress!);
  Object.keys(requirementProgress).forEach((key, i) => {
    if (i % 4 === 3) requirementProgress[key].applicability = false;
    if (i % 5 === 2) requirementProgress[key].level = 0;
  });
  const [explicitNa, derivedNa, selfOnly] = modules[1].categories.map(
    (c) => `${modules[1].id}.${c.id}`,
  );
  progress[explicitNa].applicability = false;
  for (const key of Object.keys(requirementProgress)) {
    if (key.startsWith(`${derivedNa}.`)) {
      requirementProgress[key].applicability = false;
    }
    if (key.startsWith(`${selfOnly}.`)) requirementProgress[key].level = 0;
  }
  return { progress, requirementProgress };
};

const scenarios: Record<string, Scenario> = {
  ...Object.fromEntries(
    Object.entries(fixtures).map(([name, a]) => [
      name,
      {
        progress: a.progress,
        requirementProgress: a.requirementProgress ?? {},
      },
    ]),
  ),
  "edge-cases": edgeCases(),
};

// --- independent recomputation -------------------------------------------
const NA = -1;
const oracleCategory = (
  moduleId: string,
  category: (typeof modules)[number]["categories"][number],
  s: Scenario,
): number => {
  const key = `${moduleId}.${category.id}`;
  if (s.progress[key]?.applicability === false) return NA;
  const rated: [level: number, weight: number][] = [];
  let inScope = 0;
  for (const r of category.requirements ?? []) {
    const rp = s.requirementProgress[`${key}.${r.id}`];
    if (rp && rp.applicability === false) continue;
    inScope += 1;
    if (rp && rp.level > 0) rated.push([rp.level, r.weight]);
  }
  if ((category.requirements ?? []).length > 0 && inScope === 0) return NA;
  if (rated.length === 0) return s.progress[key]?.level ?? 0;
  const weight = rated.reduce((sum, [, w]) => sum + w, 0);
  return rated.reduce((sum, [l, w]) => sum + l * w, 0) / weight;
};
const average = (pairs: [raw: number, weight: number][]): number => {
  const counted = pairs.filter(([raw]) => raw > 0);
  const weight = counted.reduce((sum, [, w]) => sum + w, 0);
  return weight
    ? counted.reduce((sum, [raw, w]) => sum + raw * w, 0) / weight
    : 0;
};
const floorLevel = (raw: number): number => (raw === NA ? NA : Math.floor(raw));
// -------------------------------------------------------------------------

const fmt = (raw: number): string => raw.toFixed(6).padStart(9);

const args = (s: Scenario): Parameters<typeof calculateOverallMaturityRaw> => [
  modules,
  s.progress,
  [],
  [],
  s.requirementProgress,
];

/** Checks one scenario against the recomputation; returns its table rows. */
const verify = (name: string): string[] => {
  const s = scenarios[name];
  const rows: string[] = [];
  const row = (key: string, raw: number, level: number, source = "") =>
    rows.push(
      `${name} | ${key} | ${fmt(raw)} | ${String(level).padStart(2)} | ${source}`.trimEnd(),
    );
  const all: [number, number][] = [];
  const moduleRaw = calculateModuleMaturityRaw(...args(s));
  const moduleLevels = calculateModuleMaturityLevels(...args(s));
  modules.forEach((m, mi) => {
    const pairs: [number, number][] = [];
    for (const c of m.categories) {
      const eff = calculateEffectiveCategoryLevel(
        m.id,
        c,
        s.progress,
        s.requirementProgress,
      );
      const expected = oracleCategory(m.id, c, s);
      expect(eff.raw).toBeCloseTo(expected, 12);
      expect(eff.display).toBe(floorLevel(expected));
      pairs.push([expected, c.weight]);
      row(`${m.id}.${c.id}`, eff.raw, eff.display, eff.source);
    }
    all.push(...pairs);
    expect(moduleRaw[mi].raw).toBeCloseTo(average(pairs), 12);
    expect(moduleLevels[mi].level).toBe(Math.floor(average(pairs)));
    row(`module ${m.id}`, moduleRaw[mi].raw, moduleLevels[mi].level);
  });
  const overallRaw = calculateOverallMaturityRaw(...args(s));
  expect(overallRaw).toBeCloseTo(average(all), 12);
  expect(calculateOverallMaturityLevel(...args(s))).toBe(
    Math.floor(average(all)),
  );
  row("overall", overallRaw, Math.floor(overallRaw));
  return rows;
};

describe("scoring oracle", () => {
  it.each(Object.keys(scenarios))(
    "%s agrees with the independent recomputation",
    (name) => {
      expect(verify(name).length).toBeGreaterThan(modules.length);
    },
  );

  it("matches the golden table", () => {
    expectGolden(
      "scoring.txt",
      [
        "scenario | key | raw | level | source",
        ...Object.keys(scenarios).flatMap(verify),
      ].join("\n"),
    );
  });
});
