import { calculateGatedMaturityScore } from "../../assessment-engine/methodologies/cumulativeGates";
import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import { buildExampleAssessment } from "./exampleAssessment";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { completeLevels } from "./testFixtures";
import type { AssessmentEvidenceFile, EvidenceAssessmentRecord } from "./types";
import {
  attachEvidenceFiles,
  criterionOpenItems,
  criterionQuestionPlan,
  nonSupportingAnswers,
  openItemsThroughLevel,
  reusableEvidenceFiles,
  splitGuidance,
} from "./walkthrough";

const model = parseEvidenceModel(
  getBundledAssessmentModelYaml("pqcmm", "1.1.0")!,
);
const profile = parseAssessmentProfile(
  getBundledAssessmentProfileYaml("pqcmm-self-assessment", "1.1.0")!,
);
// Guidance of the 1.1.0 draft: texts, texts that fold, words in total and
// words left visible. Update together with the model pin.
const FOLD_STATS = { texts: 70, folded: 46, words: 5258, visible: 2335 };
const level = (number: number) =>
  model.levels.find((item) => item.number === number)!;
const complete = (target: number) =>
  completeLevels(newEvidenceAssessment(model, profile), model, target);
const file = (id: string, sha256: string, mediaType = "application/json") =>
  ({
    id,
    name: `${id}.json`,
    mediaType,
    size: 2,
    sha256,
    addedAt: "2026-08-15T00:00:00.000Z",
    dataBase64: "e30=",
  }) satisfies AssessmentEvidenceFile;

describe("criterionQuestionPlan", () => {
  it("follows the model's group order, which lists 3.4.4 first", () => {
    // In the pinned 1.1.0 draft the SBOM group itself starts with the
    // identifier question, so group order and link order agree here. Moving
    // 3.4.4 behind 3.4.3 is a change to the model's group, not to the tool.
    const group = level(3).assessment.groups.find((item) =>
      item.questions.some(({ id }) => id === "3.4.1"),
    )!;
    expect(group.questions.map(({ id }) => id)).toEqual([
      "3.4.4",
      "3.4.1",
      "3.4.2",
      "3.4.3",
    ]);
    expect(
      criterionQuestionPlan(level(3))["3.1.3"].map(
        ({ question }) => question.id,
      ),
    ).toEqual(["3.4.4", "3.4.1", "3.4.2", "3.4.3"]);
  });

  it("keeps every link and only reorders within a criterion", () => {
    for (const item of model.levels) {
      const plan = criterionQuestionPlan(item);
      for (const criterion of item.criteria.items) {
        expect(
          plan[criterion.id].map(({ question }) => question.id).sort(),
        ).toEqual([...(criterion.assessmentQuestionIds ?? [])].sort());
      }
    }
  });

  it("shows a question linked twice under its first criterion", () => {
    const question = (id: string) => ({ id, question: id });
    const plan = criterionQuestionPlan({
      criteria: {
        introduction: "",
        items: [
          { id: "c1", text: "", assessmentQuestionIds: ["q2", "q1"] },
          { id: "c2", text: "", assessmentQuestionIds: ["q3", "q2"] },
        ],
      },
      assessment: {
        methodology: "",
        groups: [
          {
            id: "g1",
            name: "",
            kind: "assessment",
            questions: [question("q1"), question("q2")],
          },
          { id: "g2", name: "", kind: "intake", questions: [question("q3")] },
        ],
      },
    });
    expect(
      plan.c2.map(({ question: { id }, shownUnder, kind }) => [
        id,
        shownUnder,
        kind,
      ]),
    ).toEqual([
      ["q2", "c1", "assessment"],
      ["q3", "c2", "intake"],
    ]);
    expect(plan.c1.map(({ question: { id } }) => id)).toEqual(["q1", "q2"]);
  });
});

describe("splitGuidance", () => {
  const filler = "The rest of the guidance goes on for a good while longer. "
    .repeat(4)
    .trim();
  const questions = model.levels
    .flatMap((item) => item.assessment.groups)
    .flatMap((group) => group.questions);
  const words = (text: string) => text.trim().split(/\s+/).length;

  it("returns the first sentence and the rest", () => {
    expect(splitGuidance(`Record the URL. ${filler}`)).toEqual({
      lead: "Record the URL.",
      rest: filler,
    });
  });

  it("does not cut inside parentheses, abbreviations, numbers or URLs", () => {
    const lead =
      'Record exact names (e.g., ML-KEM-768. Not just "ML-KEM") as in question 1.5.1, e.g. from https://example.com/a.b for v1.2.';
    expect(splitGuidance(`${lead} ${filler}`).lead).toBe(lead);
  });

  it("does not leave Markdown emphasis open", () => {
    const lead =
      "**If a library is used (see question 1.5.1). Then:** record it.";
    expect(splitGuidance(`${lead} ${filler}`).lead).toBe(lead);
  });

  it("keeps short guidance and guidance that starts with a list whole", () => {
    expect(splitGuidance("Record it. Then stop.")).toEqual({
      lead: "Record it. Then stop.",
      rest: "",
    });
    const list = `- First item. ${filler}\n- Second item. ${filler}`;
    expect(splitGuidance(list)).toEqual({ lead: list, rest: "" });
  });

  it("loses no text from any guidance in the model", () => {
    const squash = (text: string) => text.replace(/\s+/g, "");
    const guidance = questions.flatMap((question) =>
      question.guidance ? [question.guidance] : [],
    );
    let folded = 0;
    let visible = 0;
    for (const text of guidance) {
      const { lead, rest } = splitGuidance(text);
      expect(squash(lead + rest)).toBe(squash(text));
      expect(lead.length).toBeGreaterThan(0);
      expect(rest).not.toContain("**");
      if (rest) folded += 1;
      visible += words(lead);
    }
    expect({
      texts: guidance.length,
      folded,
      words: guidance.reduce((sum, text) => sum + words(text), 0),
      visible,
    }).toEqual(FOLD_STATS);
  });

  it("does not fold a short remainder or one that holds bold text", () => {
    const short = `Record the URL. ${filler.slice(0, 190).trim()}`;
    expect(splitGuidance(short)).toEqual({ lead: short, rest: "" });
    const rule = `Record the setting. ${filler} **Use without it is a finding.**`;
    expect(splitGuidance(rule)).toEqual({ lead: rule, rest: "" });
  });

  it.each([
    ["5.2.2", /Classical use without an explicit operator setting is a/],
    ["4.3.4", /An unmitigated one is a finding against 4\.1\.2/],
    ["5.2.3", /Inconsistency between modes is a finding/],
    ["2.2.5", /The distinction between Level 1 and Level 2 is the/],
  ])("keeps the deciding sentence of %s visible", (id, sentence) => {
    const { lead, rest } = splitGuidance(
      questions.find((question) => question.id === id)!.guidance!,
    );
    expect(lead).toMatch(sentence);
    expect(rest).toBe("");
  });
});

describe("evidence file reuse", () => {
  it("offers stored files of an accepted type that are not attached here", () => {
    const files = [
      file("a", "1".repeat(64)),
      file("b", "2".repeat(64), "text/plain"),
      file("c", "3".repeat(64)),
    ];
    expect(
      reusableEvidenceFiles(files, ["a"], ["application/json"]).map(
        ({ id }) => id,
      ),
    ).toEqual(["c"]);
    expect(reusableEvidenceFiles(files, []).map(({ id }) => id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("stores a picked file exactly as the same file uploaded again", () => {
    const record = attachEvidenceFiles(
      newEvidenceAssessment(model, profile),
      { kind: "question", id: "3.4.1" },
      [file("sbom", "a".repeat(64))],
    );
    // Uploading the same bytes elsewhere yields a new id with the same digest.
    const uploaded = attachEvidenceFiles(
      record,
      { kind: "question", id: "3.4.4" },
      [file("second-upload", "a".repeat(64))],
    );
    const picked = attachEvidenceFiles(
      record,
      { kind: "question", id: "3.4.4" },
      [record.evidenceFiles[0]],
    );
    expect(picked).toEqual(uploaded);
    expect(picked.evidenceFiles).toHaveLength(1);
    expect(picked.questionProgress["3.4.4"].evidenceIds).toEqual(["sbom"]);
    // Picking it twice, or for a criterion, adds no second copy.
    const again = attachEvidenceFiles(
      attachEvidenceFiles(picked, { kind: "question", id: "3.4.4" }, [
        record.evidenceFiles[0],
      ]),
      { kind: "criterion", id: "3.1.3" },
      [record.evidenceFiles[0]],
    );
    expect(again.questionProgress["3.4.4"].evidenceIds).toEqual(["sbom"]);
    expect(again.criterionProgress["3.1.3"].evidenceIds).toEqual(["sbom"]);
    expect(again.evidenceFiles).toHaveLength(1);
  });
});

describe("open items", () => {
  const labels = (record: EvidenceAssessmentRecord, criterionId: string) => {
    const owner = model.levels.find((item) =>
      item.criteria.items.some(({ id }) => id === criterionId),
    )!;
    return criterionOpenItems(
      owner,
      owner.criteria.items.find(({ id }) => id === criterionId)!,
      record,
      profile,
    ).map((item) => item.label);
  };

  it("names the field, the file, the evidence and the conclusion", () => {
    const record = complete(3);
    expect(labels(record, "3.1.3")).toEqual([]);
    delete record.questionProgress["3.4.1"].values.generationTool;
    record.questionProgress["3.4.1"].values.generationDate = "soon";
    record.questionProgress["3.4.4"].evidenceIds = [];
    record.criterionProgress["3.1.3"].evidenceStatement = " ";
    record.criterionProgress["3.1.3"].status = "partial";
    expect(labels(record, "3.1.3")).toEqual([
      "3.4.4 SPDX or CycloneDX SBOM (file)",
      "3.4.1 Generation tool and version",
      "3.4.1 SBOM generation date is not valid",
      "Evidence statement or file",
      "Conclusion",
    ]);
  });

  it("gives a non-supporting answer as the reason", () => {
    const record = complete(5);
    record.questionProgress["5.2.2"].values.silentFallbackObserved = "yes";
    const [item, ...others] = criterionOpenItems(
      level(5),
      level(5).criteria.items[0],
      record,
      profile,
    );
    expect(others).toEqual([]);
    expect(item).toMatchObject({
      level: 5,
      criterionId: "5.1.1",
      kind: "non-supporting",
      questionId: "5.2.2",
      fieldKey: "silentFallbackObserved",
    });
    expect(item.label).toMatch(
      /^5\.2\.2 .+: "Yes" does not support the criterion$/,
    );
    expect(
      nonSupportingAnswers(
        level(5)
          .assessment.groups.flatMap((group) => group.questions)
          .find(({ id }) => id === "5.2.2")!,
        record.questionProgress["5.2.2"],
      ).map(({ fieldKey, answer }) => [fieldKey, answer]),
    ).toEqual([["silentFallbackObserved", "Yes"]]);
  });

  it("names the rule when none of its fields is filled", () => {
    const withRule = model.levels
      .flatMap((item) => item.criteria.items)
      .find((criterion) =>
        (criterion.assessmentQuestionIds ?? []).some(
          (id) =>
            model.levels
              .flatMap((item) => item.assessment.groups)
              .flatMap((group) => group.questions)
              .find((question) => question.id === id)?.response?.rules?.length,
        ),
      )!;
    const record = complete(5);
    const questions = model.levels
      .flatMap((item) => item.assessment.groups)
      .flatMap((group) => group.questions);
    const question = questions.find(
      ({ id, response }) =>
        withRule.assessmentQuestionIds!.includes(id) && response?.rules?.length,
    )!;
    const rule = question.response!.rules![0];
    for (const key of rule.fields) {
      delete record.questionProgress[question.id].values[key];
    }
    expect(labels(record, withRule.id)).toContain(
      `${question.id} ${rule.message}`,
    );
  });

  it("does not hold a higher level back for the baseline, as the scoring does not", () => {
    const record = complete(1);
    record.criterionProgress["0.1.3"].status = "not-met";
    // The scoring starts above the baseline level.
    expect(
      calculateGatedMaturityScore(model, record, profile.runtime.methodology)
        .achievedLevel,
    ).toBe(1);
    expect(openItemsThroughLevel(model, record, profile, 1)).toEqual([]);
    // Shown on its own, the baseline level still lists its open item.
    expect(openItemsThroughLevel(model, record, profile, 0)).toEqual([
      {
        level: 0,
        criterionId: "0.1.3",
        kind: "conclusion",
        label: "Conclusion",
      },
    ]);
  });

  it("lists the selected level and every level below it", () => {
    const record = complete(1);
    expect(openItemsThroughLevel(model, record, profile, 1)).toEqual([]);
    record.criterionProgress["1.1.2"].status = "not-assessed";
    const open = openItemsThroughLevel(model, record, profile, 2);
    expect(open[0]).toEqual({
      level: 1,
      criterionId: "1.1.2",
      kind: "conclusion",
      label: "Conclusion",
    });
    expect(new Set(open.map((item) => item.level))).toEqual(new Set([1, 2]));
    expect(open.filter((item) => item.level === 2).length).toBeGreaterThan(10);
  });

  it("is empty exactly where the scoring counts the criterion as met", async () => {
    const unsupported = complete(5);
    unsupported.questionProgress["5.2.2"].values.silentFallbackObserved = "yes";
    const gaps = complete(4);
    delete gaps.questionProgress["2.2.1"];
    gaps.questionProgress["3.4.1"].evidenceIds = ["missing-file"];
    gaps.criterionProgress["4.1.1"].evidenceStatement = "";
    gaps.criterionProgress["1.1.3"].status = "not-met";
    const records = [
      newEvidenceAssessment(model, profile),
      await buildExampleAssessment(model, profile),
      complete(2),
      complete(5),
      unsupported,
      gaps,
    ];
    for (const record of records) {
      const score = calculateGatedMaturityScore(
        model,
        record,
        profile.runtime.methodology,
      );
      for (const item of model.levels) {
        const results = score.levelResults.find(
          (entry) => entry.level === item.number,
        )!.criteria!;
        for (const criterion of item.criteria.items) {
          expect([
            criterion.id,
            criterionOpenItems(item, criterion, record, profile).length === 0,
          ]).toEqual([
            criterion.id,
            results.find(({ id }) => id === criterion.id)!.met,
          ]);
        }
      }
    }
  });

  // Seeded random damage to complete records, in both finding modes: the
  // named items must agree with the scoring for every criterion and level.
  it.each(["derived", "explicit"])(
    "agrees with the scoring over random records (%s findings)",
    (mode) => {
      const tuned = structuredClone(profile);
      tuned.runtime.methodology.parameters!.questionFindingMode = mode;
      let seed = 12345;
      const random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 2 ** 32;
      };
      const pick = <T>(items: T[]): T =>
        items[Math.floor(random() * items.length)];
      const questions = model.levels
        .flatMap((item) => item.assessment.groups)
        .flatMap((group) => group.questions);
      const criteria = model.levels.flatMap((item) => item.criteria.items);
      const junk = ["", " ", "soon", "no", "ftp://x", "2027-02-30", "-1|year"];
      for (let round = 0; round < 300; round += 1) {
        const record = complete(Math.floor(random() * 6));
        for (const progress of Object.values(record.questionProgress)) {
          if (mode === "explicit") progress.finding = "supports";
        }
        for (let step = 0; step < 4; step += 1) {
          const question = pick(questions);
          const answer = record.questionProgress[question.id];
          const field = pick(question.response!.fields);
          const own = record.criterionProgress[pick(criteria).id];
          const operation = Math.floor(random() * 8);
          if (operation === 0) delete record.questionProgress[question.id];
          if (operation === 1 && answer) delete answer.values[field.key];
          if (operation === 2 && answer) answer.values[field.key] = pick(junk);
          if (operation === 3 && answer) {
            const marked = field.nonSupportingValues?.[0];
            if (marked !== undefined) {
              answer.values[field.key] =
                typeof marked === "boolean" ? (marked ? "yes" : "no") : marked;
            }
          }
          if (operation === 4 && answer) {
            answer.evidenceIds = pick([[], ["missing"], ["fixture-file"]]);
          }
          if (operation === 5 && own) {
            own.status = pick(["met", "partial", "not-met", "not-assessed"]);
          }
          if (operation === 6 && own) own.evidenceStatement = pick(["", " "]);
          if (operation === 7 && answer) answer.finding = "does-not-support";
        }
        const score = calculateGatedMaturityScore(
          model,
          record,
          tuned.runtime.methodology,
        );
        for (const item of model.levels) {
          const results = score.levelResults.find(
            (entry) => entry.level === item.number,
          )!.criteria!;
          for (const criterion of item.criteria.items) {
            expect([
              criterion.id,
              criterionOpenItems(item, criterion, record, tuned).length === 0,
            ]).toEqual([
              criterion.id,
              results.find(({ id }) => id === criterion.id)!.met,
            ]);
          }
          if (item.number === 0) continue;
          expect([
            item.number,
            openItemsThroughLevel(model, record, tuned, item.number).length ===
              0,
          ]).toEqual([item.number, (score.achievedLevel ?? -1) >= item.number]);
        }
      }
    },
  );
});
