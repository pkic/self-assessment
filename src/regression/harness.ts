// Shared helpers for the PKIMM regression harness (see README.md here).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import type { Assessment, AssessmentData, Workspace } from "../types/types";
import { yamlParser } from "../utils/yamlParser";
import { buildStructureSnapshot } from "../utils/storage";
import {
  getBundledModelYaml,
  DEFAULT_MODEL_VERSION,
} from "../defaults/bundledData";
import {
  emptyFixture,
  partialFixture,
  fullFixture,
  type ReportFixture,
} from "../test-utils/reportFixtures";

export const REPO_ROOT = join(__dirname, "..", "..");
export const GOLDEN_DIR = join(__dirname, "__goldens__");
export const UPDATE = process.env.UPDATE_GOLDENS === "1";
const HOW_TO_UPDATE =
  "If this change is deliberate, regenerate with\n" +
  "  UPDATE_GOLDENS=1 npm test -- src/regression\n" +
  "and review the golden's diff in the same commit.";

/** Compare `actual` with the committed golden; rewrite it under
 *  UPDATE_GOLDENS=1. A mismatch fails with jest's line diff. */
export const expectGolden = (name: string, actual: string): void => {
  const file = join(GOLDEN_DIR, name);
  const text = actual.endsWith("\n") ? actual : `${actual}\n`;
  if (UPDATE) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return;
  }
  if (!existsSync(file)) {
    throw new Error(`Missing golden ${name}.\n${HOW_TO_UPDATE}`);
  }
  const expected = readFileSync(file, "utf8");
  if (expected === text) return;
  try {
    expect(text).toBe(expected);
  } catch (e) {
    (e as Error).message =
      `Golden ${name} no longer matches.\n${HOW_TO_UPDATE}\n\n` +
      (e as Error).message;
    throw e;
  }
};

/** Stable JSON: object keys sorted at every depth, 2-space indent. */
export const stableJson = (value: unknown): string =>
  JSON.stringify(
    value,
    (_k, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
              a < b ? -1 : a > b ? 1 : 0,
            ),
          )
        : v,
    2,
  );

// Sorts strings by UTF-16 code unit, the order `sort()` uses with no
// comparator, stated explicitly so the goldens never depend on a locale.
export const byCodeUnit = (a: string, b: string): number => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

export const sha256 = (text: string): string =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  (require("crypto") as typeof import("crypto"))
    .createHash("sha256")
    .update(text)
    .digest("hex");

export const FIXED_NOW = "2026-03-02T09:30:00.000Z";
export const modelData = yamlParser(
  getBundledModelYaml(DEFAULT_MODEL_VERSION) as string,
) as AssessmentData;

const firstRequirementKeys = (): string[] => {
  const m = modelData.modules[0];
  const c = m.categories[0];
  return (c.requirements ?? []).map((r) => `${m.id}.${c.id}.${r.id}`);
};

const fullWorkspace = (): Workspace => ({
  intake: [
    { questionId: "intake-1", question: "How many CAs?", answer: "Three." },
  ],
  workingNotes: "Interviews scheduled for week 3.",
  artifacts: [
    { id: "art-1", title: "CP/CPS v4", locator: "dms://policies/cps-v4" },
    { id: "art-2", title: "Key ceremony script", locator: "", notes: "Draft" },
  ],
  pocs: [
    {
      id: "poc-fixture-1",
      name: "Dana Lee",
      role: "PKI Architect",
      contact: "dana@example.test",
    },
  ],
  checklist: [
    { itemId: "chk-1", label: "Kick-off held", done: true, custom: true },
    { itemId: "chk-2", label: "Evidence collected", done: false, custom: true },
  ],
});

/** Turn a report fixture into a stored-shape assessment with fixed id and
 *  timestamps. Empty scalars are omitted, as the widget itself leaves them. */
const toAssessment = (
  id: string,
  f: ReportFixture,
  extra: Partial<Assessment> = {},
): Assessment => {
  const scalars = Object.fromEntries(
    Object.entries({
      organizationName: f.organizationName,
      assessorCompany: f.assessorCompany,
      assessorPosition: f.assessorPosition,
      assessmentType: f.assessmentType,
      startDate: f.startDate,
      targetDate: f.targetDate,
      finishDate: f.finishDate,
    }).filter(([, v]) => v !== ""),
  );
  const hasReqs = Object.keys(f.requirementProgress ?? {}).length > 0;
  return JSON.parse(
    JSON.stringify({
      id,
      name: f.assessmentName || "Assessment 1",
      dataVersion: f.dataVersion,
      progress: f.progress,
      enabledExtensions: [],
      assessmentName: f.assessmentName,
      assessorName: f.assessorName,
      useCaseDescription: f.useCaseDescription,
      ...(hasReqs ? { requirementProgress: f.requirementProgress } : {}),
      ...scalars,
      ...(Object.keys(f.pkiEnvironment).length > 0
        ? { pkiEnvironment: f.pkiEnvironment }
        : {}),
      ...(f.actionPlans ? { actionPlans: f.actionPlans } : {}),
      ...extra,
      sourceStructure: buildStructureSnapshot(modelData),
      meta: { createdAt: "2026-02-01T08:00:00.000Z", updatedAt: FIXED_NOW },
    }),
  ) as Assessment;
};

const withLinks = (a: Assessment): Assessment => {
  const [k0, k1] = firstRequirementKeys();
  const rp = a.requirementProgress!;
  rp[k0] = { ...rp[k0], pocId: "poc-fixture-1", artifactIds: ["art-1"] };
  rp[k1] = { ...rp[k1], interviewDate: "2026-02-10", artifactIds: ["art-2"] };
  return a;
};

/** The harness fixtures: `empty` (untouched), `quick` (category ratings only,
 *  no v2 content), `partial` (a few requirement ratings) and `full` (every
 *  requirement rated, notes, evidence, workspace, action plans). */
export const fixtures = {
  empty: toAssessment("fixture-empty", emptyFixture),
  quick: toAssessment("fixture-quick", {
    ...partialFixture,
    requirementProgress: {},
    startDate: "",
  }),
  partial: toAssessment("fixture-partial", partialFixture),
  full: withLinks(
    toAssessment("fixture-full", fullFixture, { workspace: fullWorkspace() }),
  ),
} satisfies Record<string, Assessment>;
export type FixtureName = keyof typeof fixtures;
