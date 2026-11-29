// The shell and the components both models render serve every model. They
// may read the profile's capabilities and what an item carries; they may not
// ask which model or methodology is loaded.
//
// This is a tripwire, not a proof. It reads lines, so it catches the cheap
// ways of special-casing a model (an id literal, any read of the strategy or
// of a model or profile id, a switch on either) and nothing cleverer: a
// branch on a side effect of the model, such as a tab id or a parameter that
// only one profile sets, passes. Review still has to look.
import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";

const SRC = join(__dirname, "..", "..");
const rel = (file: string): string => relative(SRC, file).replace(/\\/g, "/");

// The only shared files that may name a scoring strategy: the registry that
// maps a strategy to the component owning its assessment.
const ALLOWED_FILES = new Set(["components/Assessment/methodologyViews.ts"]);
// Lines that read the strategy without deciding anything by it.
const ALLOWED_LINES: [string, RegExp][] = [
  // The message for a strategy the widget has no view for.
  ["App.tsx", /^\s*\{profile\.runtime\.methodology\.strategy\}$/],
  // The provider's default methodology when no profile is passed: a default
  // value, not a decision.
  [
    "contexts/AssessmentTargetContext.tsx",
    /^\s*strategy: "weighted-average",$/,
  ],
];

const files = (dir: string, out: string[] = []): string[] => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files(path, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
};

// Everything under components/ is shared or PKIMM's own, except the gated
// assessment's directory; contexts and utils are used by both.
const SHARED = [
  join(SRC, "App.tsx"),
  join(SRC, "SelfAssessmentComponent.tsx"),
  ...files(join(SRC, "components")),
  ...files(join(SRC, "contexts")),
  ...files(join(SRC, "utils")),
].filter(
  (file) =>
    !rel(file).startsWith("components/EvidenceAssessment/") &&
    !ALLOWED_FILES.has(rel(file)),
);

const ID = "(pkimm|pqcmm|pqc|pkimm-self-assessment|pqcmm-self-assessment)";
const FORBIDDEN: [string, RegExp][] = [
  ["names a model or profile id", new RegExp(`["'\`]${ID}["'\`]`, "i")],
  [
    "tests a string for a model id",
    /(startsWith|endsWith|includes|indexOf|match|test)\(\s*["'`\/]\^?(pq|pki)/i,
  ],
  ["matches a model id by pattern", /\/\^?(pqc|pkimm|pqcmm)[^/]*\/[a-z]*\./i],
  [
    "reads a model or profile id",
    /\b(modelId|model\??\.id|profile\??\.id|\.abbreviation)\b/,
  ],
  ["reads runtime.experience", /\bexperience\b/],
  ["reads the scoring strategy", /\.strategy\b/],
  [
    "destructures the scoring strategy",
    /\{[^}]*\bstrategy\b[^}]*\}\s*=\s*\w*[mM]ethodology/,
  ],
  [
    "names a scoring strategy",
    /["'`](weighted-average|cumulative-gates|weighted-maturity|evidence-gated-maturity)["'`]/,
  ],
];

const findingsIn = (file: string, text: string): string[] =>
  text.split("\n").flatMap((line, index) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return [];
    if (
      ALLOWED_LINES.some(
        ([name, pattern]) => name === file && pattern.test(line),
      )
    ) {
      return [];
    }
    return FORBIDDEN.filter(([, pattern]) => pattern.test(line)).map(
      ([what]) => `${file}:${index + 1} ${what}`,
    );
  });

describe("shared shell code", () => {
  it("covers the shell, the primitives and the components both models use", () => {
    const names = SHARED.map(rel);
    for (const name of [
      "App.tsx",
      "components/Assessment/TabNav.tsx",
      "components/Assessment/AssessmentShell.tsx",
      "components/Assessment/Assessment.tsx",
      "components/SaveStatusChip/SaveStatusChip.tsx",
      "components/ui/Button/Button.tsx",
      "contexts/AssessmentTargetContext.tsx",
      "utils/saveStatus.ts",
    ]) {
      expect(names).toContain(name);
    }
    expect(names.some((name) => name.includes("EvidenceAssessment/"))).toBe(
      false,
    );
  });

  it("does not branch on a model or methodology id", () => {
    expect(
      SHARED.flatMap((file) =>
        findingsIn(rel(file), readFileSync(file, "utf8")),
      ),
    ).toEqual([]);
  });

  it("trips on the cheap ways of special-casing a model", () => {
    const lines = [
      `if (profile.profile.model.id.startsWith("pq")) hideHelp();`,
      `if (["pqcmm"].includes(profile.profile.model.id)) hideHelp();`,
      `const gated = methodology.strategy.includes("gates");`,
      `switch (methodology.strategy) { case GATED: return null; }`,
      `const { strategy } = methodology; if (strategy !== WEIGHTED) return null;`,
      `if (profile.profile.id === "pqcmm-self-assessment") hide();`,
      `if (model.abbreviation.toLowerCase() === abbr) hide();`,
      `if (profile.runtime["experience"] === EXPERIENCE) hide();`,
      `const isPqc = /pqc/i.test(profile.profile.title);`,
      `if (profile.runtime.experience === kind) hide();`,
      `if (modelId === current) hide();`,
    ];
    for (const line of lines) {
      expect([line, findingsIn("x.ts", line).length > 0]).toEqual([line, true]);
    }
  });

  it("is a tripwire: a branch on a side effect of the model passes", () => {
    // Listed so nobody takes a green run for a guarantee.
    const missed = [
      `if (profile.runtime.methodology.parameters.baselineLevel !== undefined) hide();`,
      `if (!capabilities.scopeTab && !capabilities.extensionsTab) renderGatedHeader();`,
      `if (modules.some((m) => m.id.startsWith("level-"))) hide();`,
    ];
    for (const line of missed) expect(findingsIn("x.ts", line)).toEqual([]);
  });
});
