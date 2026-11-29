import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { calculateGatedMaturityScore } from "../../assessment-engine/methodologies/cumulativeGates";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import {
  baselineReport,
  openItemsForLevel,
  withReportedBaseline,
} from "./baseline";
import { levelOutline } from "./levelOutline";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { completePqcmmSubject } from "./testFixtures";

const model = parseEvidenceModel(
  getBundledAssessmentModelYaml("pqcmm", "1.1.0")!,
);
const profile = parseAssessmentProfile(
  getBundledAssessmentProfileYaml("pqcmm-self-assessment", "1.1.0")!,
);
const achieved = (record: ReturnType<typeof newEvidenceAssessment>) =>
  calculateGatedMaturityScore(model, record, profile.runtime.methodology)
    .achievedLevel;

describe("reported baseline", () => {
  it("does not let a preset status establish the baseline", () => {
    const preset = newEvidenceAssessment(model, profile);
    // The stored default still says "met"; scoring alone would accept it.
    expect(achieved(preset)).toBe(0);
    const record = withReportedBaseline(model, profile, preset);
    expect(record.criterionProgress["0.1.3"].status).toBe("not-assessed");
    expect(record.criterionProgress["0.1.4"].status).toBe("not-assessed");
    expect(achieved(record)).toBeNull();
  });

  it("names what is missing, then establishes the level once it is given", () => {
    let record = withReportedBaseline(
      model,
      profile,
      newEvidenceAssessment(model, profile),
    );
    expect(
      openItemsForLevel(model, record, profile, 0).map((item) => item.label),
    ).toEqual([
      "Subject: Product or service",
      "Subject: Product version or release",
      "Subject: Inventory identifier",
      "Statement",
    ]);
    completePqcmmSubject(record);
    record = withReportedBaseline(model, profile, record);
    expect(baselineReport(model, profile, record)?.items).toMatchObject([
      { source: "subject", established: true, missing: [] },
      { source: "statement", established: false, missing: ["Statement"] },
    ]);
    expect(achieved(record)).toBeNull();
    record.criterionProgress["0.1.4"].evidenceStatement = "Nothing yet.";
    record = withReportedBaseline(model, profile, record);
    expect(record.criterionProgress["0.1.4"].status).toBe("met");
    expect(achieved(record)).toBe(0);
    expect(openItemsForLevel(model, record, profile, 0)).toEqual([]);
    // Nothing to change: the same record comes back.
    expect(withReportedBaseline(model, profile, record)).toBe(record);
  });

  it("leaves the levels above the baseline to the walkthrough", () => {
    const record = withReportedBaseline(
      model,
      profile,
      newEvidenceAssessment(model, profile),
    );
    const items = openItemsForLevel(model, record, profile, 1);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.level === 1)).toBe(true);
  });
});

describe("levelOutline", () => {
  const outline = (level: number) =>
    levelOutline(model.levels.find((item) => item.number === level)!).map(
      (section) => [
        section.name ?? "",
        section.entries.map((entry) =>
          entry.kind === "conclusion"
            ? `=${entry.criterion.id}`
            : `${entry.kind === "detail" ? "~" : ""}${entry.question.id}`,
        ),
      ],
    );

  it("keeps the groups in model order with each conclusion after its last question", () => {
    expect(outline(1)).toEqual([
      [
        "Algorithm Availability",
        ["1.2.1", "1.2.2", "~1.2.3", "1.2.4", "=1.1.1"],
      ],
      ["Component Coverage", ["~1.3.1", "~1.3.2", "~1.3.3"]],
      ["Configuration & Enablement", ["1.4.1", "=1.1.2", "1.4.2", "=1.1.3"]],
      ["Evidence & Testing", ["~1.5.1", "~1.5.2", "~1.5.3", "~1.5.4"]],
      ["Roadmap", ["~1.6.1"]],
    ]);
  });

  it("puts criteria that link no question in a section of their own", () => {
    expect(outline(0)).toEqual([
      [
        "Supplier Intake Questions",
        ["~0.2.1", "~0.2.2", "~0.2.3", "~0.2.4", "~0.2.5"],
      ],
      ["", ["=0.1.3", "=0.1.4"]],
    ]);
  });
});
