// Every profile that can mount an assessment is validated for it: the view
// is chosen by the scoring strategy, so the checks follow the strategy too.
import { readFileSync } from "fs";
import { join } from "path";
import { parseAssessmentProfile } from "./profile";
import { getBundledAssessmentProfileYaml } from "../defaults/assessmentProfiles";
import { assessmentViewFor } from "../components/Assessment/methodologyViews";

jest.mock("../components/Assessment/Assessment", () => ({
  Assessment: () => null,
}));
jest.mock("../components/EvidenceAssessment/EvidenceAssessment", () => ({
  EvidenceAssessment: () => null,
}));

const pkimm = readFileSync(
  join(__dirname, "..", "public", "pkimm-self-assessment-profile-1.0.0.yaml"),
  "utf8",
);
const pqcmm = getBundledAssessmentProfileYaml(
  "pqcmm-self-assessment",
  "1.1.0",
)!;
const mounts = (yaml: string): boolean =>
  Boolean(assessmentViewFor(parseAssessmentProfile(yaml).runtime.methodology));

describe("profiles that can mount", () => {
  it("accepts the bundled profiles", () => {
    expect(mounts(pkimm)).toBe(true);
    expect(mounts(pqcmm)).toBe(true);
  });

  it("refuses weighted parameters outside the supported range", () => {
    expect(() =>
      parseAssessmentProfile(
        pkimm.replace("maximumLevel: 5", "maximumLevel: 9"),
      ),
    ).toThrow();
  });

  it("refuses the same profile under another experience name", () => {
    const custom = pkimm
      .replace("experience: weighted-maturity", "experience: custom")
      .replace("maximumLevel: 5", "maximumLevel: 9");
    expect(custom).toContain("experience: custom");
    expect(custom).toContain("maximumLevel: 9");
    expect(() => parseAssessmentProfile(custom)).toThrow(
      "The weighted-average strategy requires the weighted-maturity experience.",
    );
    // Also with parameters that would pass: the experience has to match.
    expect(() =>
      parseAssessmentProfile(
        pkimm.replace("experience: weighted-maturity", "experience: custom"),
      ),
    ).toThrow();
  });

  it("refuses a gated strategy under another experience name", () => {
    const custom = pqcmm.replace(
      "experience: evidence-gated-maturity",
      "experience: custom",
    );
    expect(custom).toContain("experience: custom");
    expect(() => parseAssessmentProfile(custom)).toThrow();
  });

  it("has no view for a strategy the widget does not know", () => {
    expect(assessmentViewFor({ strategy: "something-else" })).toBeUndefined();
  });
});
