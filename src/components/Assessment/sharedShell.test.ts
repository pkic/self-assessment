// The shell and the shared primitives serve every model. They may read the
// profile's capabilities and what an item carries; they may not ask which
// model or methodology is loaded. This test fails when one of them does.
import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";

const SRC = join(__dirname, "..", "..");

// The only shared files that may name a scoring strategy: the registry that
// maps a strategy to the component owning its assessment.
const ALLOWED = new Set(["components/Assessment/methodologyViews.ts"]);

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

const SHARED = [
  join(SRC, "App.tsx"),
  ...files(join(SRC, "components", "Assessment")),
  ...files(join(SRC, "components", "ui")),
].filter((file) => !ALLOWED.has(relative(SRC, file).replace(/\\/g, "/")));

const FORBIDDEN: [string, RegExp][] = [
  [
    "compares with a model id",
    /[!=]==?\s*["'`](pkimm|pqcmm)["'`]|["'`](pkimm|pqcmm)["'`]\s*[!=]==?/i,
  ],
  [
    "reads the model id or abbreviation to decide",
    /\b(modelId|model\.id|model\.abbreviation|assessment\.model)\b\s*[!=]==?/,
  ],
  ["reads runtime.experience", /runtime\??\.experience/],
  [
    "names a scoring strategy",
    /["'`](weighted-average|cumulative-gates|weighted-maturity|evidence-gated-maturity)["'`]/,
  ],
  ["compares the strategy", /\.strategy\s*[!=]==?/],
];

describe("shared shell code", () => {
  it("covers the shell, the tab strip and the primitives", () => {
    const names = SHARED.map((file) => relative(SRC, file));
    expect(names).toContain("App.tsx");
    expect(names).toContain(join("components", "Assessment", "TabNav.tsx"));
    expect(names).toContain(
      join("components", "Assessment", "AssessmentShell.tsx"),
    );
    expect(names.length).toBeGreaterThan(20);
  });

  it("does not branch on a model or methodology id", () => {
    const findings = SHARED.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          FORBIDDEN.filter(([, pattern]) => pattern.test(line)).map(
            ([what]) => `${relative(SRC, file)}:${index + 1} ${what}`,
          ),
        ),
    );
    expect(findings).toEqual([]);
  });
});
