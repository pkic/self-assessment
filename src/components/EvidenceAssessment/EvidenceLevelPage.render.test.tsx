import React from "react";
import { Document } from "@react-pdf/renderer";
import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import { renderPdfText } from "../../test-utils/pdfText";
// Registers the report fonts.
import "../../utils/pdf/theme";
import { baselineReport, withReportedBaseline } from "./baseline";
import { EvidenceLevelPage } from "./EvidenceLevelPage";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { completePqcmmSubject } from "./testFixtures";

const load = (version: string) => ({
  model: parseEvidenceModel(getBundledAssessmentModelYaml("pqcmm", version)!),
  profile: parseAssessmentProfile(
    getBundledAssessmentProfileYaml("pqcmm-self-assessment", version)!,
  ),
});
const flat = (text: string): string => text.replace(/\s+/g, " ");

describe("Level 0 in the PDF report", () => {
  it("prints what was reported, not a conclusion, for a reported baseline", async () => {
    const { model, profile } = load("1.1.0");
    const draft = newEvidenceAssessment(model, profile);
    completePqcmmSubject(draft);
    draft.criterionProgress["0.1.4"].evidenceStatement =
      "A beta release offers ML-KEM-768.";
    const record = withReportedBaseline(model, profile, draft);
    const text = flat(
      await renderPdfText(
        <Document>
          <EvidenceLevelPage
            level={model.levels[0]}
            profile={profile}
            record={record}
            baseline={baselineReport(model, profile, record)}
          />
        </Document>,
      ),
    );
    expect(text).toContain("Given in the subject details of this report.");
    expect(text).toContain("Statement: A beta release offers ML-KEM-768.");
    expect(text).toContain("Reported");
    expect(text).not.toContain("Status: met");
    expect(text).not.toContain("Evidence statement");
  });

  it("names what is not reported", async () => {
    const { model, profile } = load("1.1.0");
    const record = withReportedBaseline(
      model,
      profile,
      newEvidenceAssessment(model, profile),
    );
    const text = flat(
      await renderPdfText(
        <Document>
          <EvidenceLevelPage
            level={model.levels[0]}
            profile={profile}
            record={record}
            baseline={baselineReport(model, profile, record)}
          />
        </Document>,
      ),
    );
    expect(text).toContain("Not reported (Statement)");
    expect(text).toContain("Statement: Not given");
    expect(text).not.toContain("Status:");
  });

  it("keeps the conclusion where the baseline is concluded (1.0.1)", async () => {
    const { model, profile } = load("1.0.1");
    const record = newEvidenceAssessment(model, profile);
    expect(baselineReport(model, profile, record)).toBeNull();
    const text = flat(
      await renderPdfText(
        <Document>
          <EvidenceLevelPage
            level={model.levels[0]}
            profile={profile}
            record={record}
            baseline={null}
          />
        </Document>,
      ),
    );
    expect(text).toContain("Status: not-assessed");
    expect(text).toContain("Evidence statement: Not provided");
  });
});
