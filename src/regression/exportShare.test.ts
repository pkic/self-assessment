// Gate 5: the YAML download, its import round trip, and share links. Extends
// the exact-string tests in src/utils/urlGenerator.test.ts (which pin small
// hand-built inputs) with the harness fixtures run through the real download
// path, including the compressed `full` param of a full assessment.
import type { Assessment } from "../types/types";
import {
  downloadAssessmentYAML,
  generateURL,
  decodeProgressHash,
} from "../utils/urlGenerator";
import { importYAMLFile, importAssessmentFile } from "../utils/storage";
import { normalizeAssessmentActionPlans } from "../utils/actionPlans";
import {
  expectGolden,
  fixtures,
  modelData,
  sha256,
  stableJson,
  FIXED_NOW,
  type FixtureName,
} from "./harness";

const names = Object.keys(fixtures) as FixtureName[];

/** Runs the widget's download and returns the file name and bytes. */
const download = async (
  a: Assessment,
): Promise<{ file: string; text: string }> => {
  const anchor = { href: "", download: "", click: jest.fn() };
  let blob: Blob | undefined;
  (globalThis as { document?: unknown }).document = {
    createElement: () => anchor,
  };
  jest.spyOn(URL, "createObjectURL").mockImplementation((b) => {
    blob = b as Blob;
    return "blob:test";
  });
  jest.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  downloadAssessmentYAML(a);
  expect(anchor.click).toHaveBeenCalledTimes(1);
  expect(blob!.type).toBe("text/yaml");
  return { file: anchor.download, text: await blob!.text() };
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(FIXED_NOW) });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete (globalThis as { document?: unknown }).document;
});

describe("YAML export", () => {
  it.each(["quick", "full"] as const)(
    "%s fixture downloads the golden file",
    async (name) => {
      const { file, text } = await download(fixtures[name]);
      expectGolden(`export.${name}.yaml.txt`, `# file: ${file}\n${text}`);
    },
  );

  it("every fixture's download has the golden name, stamp and digest", async () => {
    const rows: string[] = [];
    for (const name of names) {
      const { file, text } = await download(fixtures[name]);
      const stamp = /^stateSchemaVersion: (\d+)$/m.exec(text)![1];
      rows.push(
        `${name}: ${file}  stateSchemaVersion ${stamp}  ${text.length} bytes  sha256 ${sha256(text)}`,
      );
    }
    expectGolden("export.digests.txt", rows.join("\n"));
  });

  it.each(names)("%s fixture survives export then import", async (name) => {
    const original = fixtures[name];
    const { text } = await download(original);
    const imported = importYAMLFile(text);
    expect(stableJson(imported)).toBe(
      stableJson(normalizeAssessmentActionPlans(original)),
    );
    const result = importAssessmentFile(text);
    expect(result.ok && result.assessment.id).toBe(original.id);
    // Exporting what was imported gives the same bytes, except that import
    // reorders the fields of an action plan (same content, new key order).
    // That second export is then stable.
    const second = (await download(imported)).text;
    expect(second === text).toBe(name !== "full");
    expect((await download(importYAMLFile(second))).text).toBe(second);
  });
});

describe("share links", () => {
  const HOST = "https://host.example/assess/?lang=en";
  const urlOf = (a: Assessment): string => {
    (globalThis as { window?: unknown }).window = { location: { href: HOST } };
    try {
      return generateURL({
        progress: a.progress,
        enabledExtensions: [],
        dataVersion: a.dataVersion,
        stateSchemaVersion: 1,
        assessmentName: a.assessmentName,
        assessorName: a.assessorName,
        useCaseDescription: a.useCaseDescription,
        modules: modelData.modules,
        requirementProgress: a.requirementProgress,
      });
    } finally {
      delete (globalThis as { window?: unknown }).window;
    }
  };

  it("quick, partial and full fixtures produce the golden URLs", () => {
    const rows = (["quick", "partial", "full"] as const).flatMap((name) => {
      const url = urlOf(fixtures[name]);
      const params = new URLSearchParams(new URL(url).hash.slice(1));
      return [
        `## ${name}: ${url.length} characters, params ${[...params.keys()].join(" ")}`,
        url,
        "",
      ];
    });
    expectGolden("share.urls.txt", rows.join("\n"));
  });

  it("a quick link carries no full param and decodes to the rated levels", () => {
    const a = fixtures.quick;
    const hash = new URL(urlOf(a)).hash.slice(1);
    expect(hash).not.toContain("full=");
    const decoded = decodeProgressHash(hash)!;
    expect(decoded.requirementProgress).toBeUndefined();
    expect(decoded.stateSchemaVersion).toBe(1);
    expect(decoded.progress).toEqual(
      Object.fromEntries(
        Object.entries(a.progress).map(([k, p]) => [
          k,
          { level: p.level, applicability: p.applicability },
        ]),
      ),
    );
    expect(decoded.assessmentName).toBe(a.assessmentName);
  });

  it("a full link decodes to every requirement's level and scope, without notes", () => {
    const a = fixtures.full;
    const decoded = decodeProgressHash(new URL(urlOf(a)).hash.slice(1))!;
    expect(decoded.requirementProgress).toEqual(
      Object.fromEntries(
        Object.entries(a.requirementProgress!).map(([k, r]) => [
          k,
          {
            level: r.level,
            applicability: r.applicability,
            notes: "",
            evidence: "",
          },
        ]),
      ),
    );
  });
});
