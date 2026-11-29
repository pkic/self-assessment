import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { calculateGatedMaturityScore } from "../../assessment-engine/methodologies/cumulativeGates";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import {
  baselineReport,
  openItemsForLevel,
  withBaselineState,
  withReportedBaseline,
} from "./baseline";
import { buildMaturityGateVisualization } from "../../assessment-engine/visualizations/maturityGates";
import { levelOutline } from "./levelOutline";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { completeLevels, completePqcmmSubject } from "./testFixtures";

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
      {
        source: "statement",
        established: false,
        missing: [{ label: "Statement" }],
      },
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

  it("heads the list for a higher level with the missing baseline inputs", () => {
    const record = withReportedBaseline(
      model,
      profile,
      completeLevels(newEvidenceAssessment(model, profile), model, 1),
    );
    completePqcmmSubject(record);
    record.criterionProgress["0.1.4"].evidenceStatement = "";
    record.criterionProgress["0.1.4"].status = "not-assessed";
    // Level 1 is reached by the score, the baseline statement is not given.
    expect(achieved(record)).toBe(1);
    const items = openItemsForLevel(model, record, profile, 2);
    expect(items[0]).toMatchObject({
      level: 0,
      criterionId: "0.1.4",
      label: "Statement",
    });
    expect(items.slice(1).every((item) => item.level === 2)).toBe(true);
    expect(
      withBaselineState(
        buildMaturityGateVisualization(
          calculateGatedMaturityScore(
            model,
            record,
            profile.runtime.methodology,
          ),
          model.levels,
        ),
        baselineReport(model, profile, record),
      )[0],
    ).toMatchObject({
      level: 0,
      status: "incomplete",
      statusLabel: "Not reported yet",
      criteriaMet: 1,
    });
  });

  it("carries the subject field each missing input belongs to", () => {
    const record = newEvidenceAssessment(model, profile);
    expect(
      openItemsForLevel(model, record, profile, 0)
        .filter((item) => item.kind === "field")
        .map((item) => item.fieldKey),
    ).toEqual(["productName", "productVersion", "cpe"]);
  });

  it("never replaces a conclusion somebody recorded", () => {
    const imported = newEvidenceAssessment(model, profile);
    completePqcmmSubject(imported);
    imported.criterionProgress["0.1.4"] = {
      ...imported.criterionProgress["0.1.4"],
      status: "not-met",
      evidenceStatement: "Vendor declined to answer.",
    };
    const record = withReportedBaseline(model, profile, imported);
    expect(record.criterionProgress["0.1.4"].status).toBe("not-met");
    expect(achieved(record)).toBeNull();
    expect(
      openItemsForLevel(model, record, profile, 0).map((item) => item.label),
    ).toEqual(["Recorded as Not met"]);
    for (const status of ["partial", "not-met"]) {
      imported.criterionProgress["0.1.3"].status = status;
      expect(
        withReportedBaseline(model, profile, imported).criterionProgress[
          "0.1.3"
        ].status,
      ).toBe(status);
    }
  });

  it("tolerates a stored entry without a statement", () => {
    const record = newEvidenceAssessment(model, profile);
    record.criterionProgress["0.1.4"] = {
      status: "met",
    } as (typeof record.criterionProgress)[string];
    expect(baselineReport(model, profile, record)?.items[1].established).toBe(
      false,
    );
  });
});

describe("a baseline that is concluded, not reported (PQCMM 1.0.1)", () => {
  const model101 = parseEvidenceModel(
    getBundledAssessmentModelYaml("pqcmm", "1.0.1")!,
  );
  const profile100 = parseAssessmentProfile(
    getBundledAssessmentProfileYaml("pqcmm-self-assessment", "1.0.1")!,
  );

  it("leaves Level 0 to the assessor's own conclusions", () => {
    const record = newEvidenceAssessment(model101, profile100);
    completePqcmmSubject(record);
    const ids = model101.levels[0].criteria.items.map(({ id }) => id);
    expect(ids).toEqual(["0.1.1", "0.1.2"]);
    for (const id of ids) {
      record.criterionProgress[id] = {
        status: "not-assessed",
        evidenceStatement: "Any text.",
        notes: "",
        evidenceIds: [],
      };
    }
    expect(baselineReport(model101, profile100, record)).toBeNull();
    // A complete subject and a statement assert nothing.
    expect(withReportedBaseline(model101, profile100, record)).toBe(record);
    expect(
      calculateGatedMaturityScore(
        model101,
        record,
        profile100.runtime.methodology,
      ).achievedLevel,
    ).toBeNull();
    expect(
      openItemsForLevel(model101, record, profile100, 0).map(
        (item) => item.kind,
      ),
    ).toEqual(["conclusion", "conclusion"]);
    // And the assessor's own conclusion counts, as before.
    for (const id of ids) record.criterionProgress[id].status = "met";
    expect(
      calculateGatedMaturityScore(
        model101,
        withReportedBaseline(model101, profile100, record),
        profile100.runtime.methodology,
      ).achievedLevel,
    ).toBe(0);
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
