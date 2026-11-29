// Pins the level the scoring strategy gives the existing fixtures, so a change
// to how the walkthrough is presented cannot move a level unnoticed. This file
// imports nothing from the walkthrough code.
import { calculateGatedMaturityScore } from "../../assessment-engine/methodologies/cumulativeGates";
import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import { buildExampleAssessment } from "./exampleAssessment";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { completeLevels } from "./testFixtures";
import type { EvidenceAssessmentRecord } from "./types";

const model = parseEvidenceModel(
  getBundledAssessmentModelYaml("pqcmm", "1.1.0")!,
);
const profile = parseAssessmentProfile(
  getBundledAssessmentProfileYaml("pqcmm-self-assessment", "1.1.0")!,
);

const summary = (record: Parameters<typeof calculateGatedMaturityScore>[1]) => {
  const score = calculateGatedMaturityScore(
    model,
    record,
    profile.runtime.methodology,
  );
  return {
    achievedLevel: score.achievedLevel,
    nextLevel: score.nextLevel,
    criteriaMet: score.criteriaMet,
    questionsAnswered: score.questionsAnswered,
    perLevel: score.levelResults.map((level) => level.criteriaMet),
    blockers: score.levelResults.flatMap((level) => level.blockers),
  };
};

const notAssessedFrom = (level: number): string[] =>
  model.levels
    .filter((item) => item.number >= level)
    .flatMap((item) => item.criteria.items)
    .map((criterion) => `${criterion.id}: not-assessed`);

describe("pinned levels for the existing fixtures", () => {
  it("a new assessment claims Level 0", () => {
    expect(summary(newEvidenceAssessment(model, profile))).toEqual({
      achievedLevel: 0,
      nextLevel: 1,
      criteriaMet: 2,
      questionsAnswered: 0,
      perLevel: [2, 0, 0, 0, 0, 0],
      blockers: notAssessedFrom(1),
    });
  });

  it("the example assessment stays at Level 0", async () => {
    // Its Level 1 answers put text in date and URL fields, so they are not
    // complete answers.
    expect(summary(await buildExampleAssessment(model, profile))).toEqual({
      achievedLevel: 0,
      nextLevel: 1,
      criteriaMet: 2,
      questionsAnswered: 0,
      perLevel: [2, 0, 0, 0, 0, 0],
      blockers: [
        "1.1.1: assessment questions 1.2.1, 1.2.2, 1.2.4 do not support the criterion",
        "1.1.2: assessment questions 1.4.1 do not support the criterion",
        "1.1.3: assessment questions 1.4.2 do not support the criterion",
        ...notAssessedFrom(2),
      ],
    });
  });

  it.each([
    [1, 5, 5, [2, 3, 0, 0, 0, 0]],
    [2, 9, 14, [2, 3, 4, 0, 0, 0]],
    [3, 14, 27, [2, 3, 4, 5, 0, 0]],
    [4, 19, 41, [2, 3, 4, 5, 5, 0]],
    [5, 23, 53, [2, 3, 4, 5, 5, 4]],
  ])(
    "a record completed up to Level %i reaches that level",
    (target, criteriaMet, questionsAnswered, perLevel) => {
      expect(
        summary(
          completeLevels(newEvidenceAssessment(model, profile), model, target),
        ),
      ).toEqual({
        achievedLevel: target,
        nextLevel: target < 5 ? target + 1 : null,
        criteriaMet,
        questionsAnswered,
        perLevel,
        blockers: notAssessedFrom(target + 1),
      });
    },
  );

  // Each gate on its own: one thing wrong in an otherwise complete record
  // keeps the level from being established and is named as the blocker.
  it.each<[string, number, (record: EvidenceAssessmentRecord) => void, string]>(
    [
      [
        "no evidence on a criterion of the first level that needs it",
        1,
        (record) => {
          record.criterionProgress["1.1.2"].evidenceStatement = " ";
        },
        "1.1.2: evidence is required",
      ],
      [
        "a criterion concluded as partial",
        3,
        (record) => {
          record.criterionProgress["3.1.2"].status = "partial";
        },
        "3.1.2: partial",
      ],
      [
        "a required file that is missing",
        3,
        (record) => {
          record.questionProgress["3.4.4"].evidenceIds = [];
        },
        "3.1.3: assessment questions 3.4.4 do not support the criterion",
      ],
      [
        "an at-least-one rule with none of its fields filled",
        2,
        (record) => {
          delete record.questionProgress["2.2.4"].values.supportPolicyUrl;
          delete record.questionProgress["2.2.4"].values.policyClause;
        },
        "2.1.1: assessment questions 2.2.4 do not support the criterion",
      ],
    ],
  )("%s holds the level back", (_name, target, damage, blocker) => {
    const record = completeLevels(
      newEvidenceAssessment(model, profile),
      model,
      target,
    );
    expect(summary(record).achievedLevel).toBe(target);
    damage(record);
    expect(summary(record)).toMatchObject({
      achievedLevel: target - 1,
      nextLevel: target,
      blockers: [blocker, ...notAssessedFrom(target + 1)],
    });
  });

  it("an answer the model marks as non-supporting holds Level 5 back", () => {
    const record = completeLevels(
      newEvidenceAssessment(model, profile),
      model,
      5,
    );
    record.questionProgress["5.2.2"].values.silentFallbackObserved = "yes";
    expect(summary(record)).toMatchObject({
      achievedLevel: 4,
      blockers: [
        "5.1.1: assessment questions 5.2.2 do not support the criterion",
      ],
    });
  });
});
