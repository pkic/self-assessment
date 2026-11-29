import "fake-indexeddb/auto";
import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import { EvidenceAssessment } from "./EvidenceAssessment";
import { loadEvidenceModel } from "./loadAssessment";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { listEvidenceAssessments, saveEvidenceAssessment } from "./storage";
import { completeLevels } from "./testFixtures";
import type { EvidenceAssessmentRecord } from "./types";

jest.mock("./pdf", () => ({ downloadEvidenceAssessmentPdf: jest.fn() }));
// The real loader, replaceable for one test that needs a model of its own.
jest.mock("./loadAssessment", () => {
  const actual = jest.requireActual("./loadAssessment");
  return { ...actual, loadEvidenceModel: jest.fn(actual.loadEvidenceModel) };
});

const model = parseEvidenceModel(
  getBundledAssessmentModelYaml("pqcmm", "1.1.0")!,
);
const profile = parseAssessmentProfile(
  getBundledAssessmentProfileYaml("pqcmm-self-assessment", "1.1.0")!,
);

/** Opens a stored record at the given level. */
const open = async (record: EvidenceAssessmentRecord, level: number) => {
  await saveEvidenceAssessment(record);
  const view = render(<EvidenceAssessment src={null} profile={profile} />);
  await screen.findByRole("heading", { name: "PQCMM Assessment" });
  fireEvent.click(
    within(
      screen.getByRole("complementary", { name: "Assessment progress" }),
    ).getByRole("button", { name: new RegExp(`^Level ${level} `) }),
  );
  return view;
};
const criterion = (id: string) =>
  within(screen.getByRole("main")).getByRole("article", {
    name: new RegExp(`^Criterion ${id.replace(/\./g, "\\.")}:`),
  });
const frame = () =>
  new Promise((resolve) => window.requestAnimationFrame(resolve));

describe("PQCMM walkthrough", () => {
  it("folds question guidance to its first sentence", async () => {
    await open(newEvidenceAssessment(model, profile), 1);
    const more = within(criterion("1.1.1"))
      .getByText("More guidance for question 1.2.1")
      .closest("details")!;
    expect(more).not.toHaveAttribute("open");
    // Only the first sentence stands outside the disclosure.
    expect(more.parentElement!.firstChild).toHaveTextContent(
      /^Record exact algorithm names and parameter sets .*"PQC"\)\.$/,
    );
    expect(more).toHaveTextContent(/Request two URLs/);
  });

  it("names what keeps a concluded criterion from counting", async () => {
    const record = completeLevels(
      newEvidenceAssessment(model, profile),
      model,
      5,
    );
    record.questionProgress["5.2.2"].values.silentFallbackObserved = "yes";
    delete record.questionProgress["5.2.3"].values.deploymentModes;
    const { container } = await open(record, 5);
    const card = criterion("5.1.1");
    expect(within(card).getByText("Met, not yet supported")).toBeVisible();
    expect(
      within(card).getByText("This does not count as Met yet. Still open:")
        .nextElementSibling,
    ).toHaveTextContent(
      /5\.2\.2 .+: "Yes" does not support the criterion.*5\.2\.3 .+/,
    );
    // The answer is complete, but it is not shown as plain "Answered".
    const step = within(card).getByText("5.2.2").closest("li") as HTMLElement;
    expect(within(step).getByText("Does not support")).toBeInTheDocument();
    expect(within(step).queryByText("Answered")).toBeNull();
    expect(
      within(step).getByText("This answer does not support the criterion:"),
    ).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("lists every open item up to the level and moves to its control", async () => {
    const record = completeLevels(
      newEvidenceAssessment(model, profile),
      model,
      2,
    );
    delete record.questionProgress["1.2.2"].values.releaseIdentifier;
    record.criterionProgress["2.1.2"].evidenceStatement = "";
    await open(record, 2);
    const list = screen
      .getByText("Open before Level 2 is established: 2")
      .closest("details")!;
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      expect.stringMatching(/^Level 1, criterion 1\.1\.1: 1\.2\.2 .+/),
      "Level 2, criterion 2.1.2: Evidence statement or file",
    ]);

    fireEvent.click(links[1]);
    await frame();
    expect(document.activeElement).toBe(
      within(criterion("2.1.2")).getByLabelText(/^Evidence/),
    );

    // An item of a lower level shows that level, then its field.
    fireEvent.click(links[0]);
    await frame();
    expect(
      screen.getByRole("heading", { level: 3, name: "Initial" }),
    ).toBeInTheDocument();
    const field = record.questionProgress["1.2.2"];
    expect(field.values.releaseIdentifier).toBeUndefined();
    expect(document.activeElement?.closest("li")).toBe(
      within(criterion("1.1.1")).getByText("1.2.2").closest("li"),
    );
    expect(document.activeElement).toHaveValue("");
    expect(
      screen.getByText("Open before Level 1 is established: 1"),
    ).toBeInTheDocument();
  });

  it("attaches a file that is already in the assessment", async () => {
    const record = completeLevels(
      newEvidenceAssessment(model, profile),
      model,
      3,
    );
    record.questionProgress["3.4.4"].evidenceIds = [];
    const { container } = await open(record, 3);
    const card = criterion("3.1.3");
    const owner = /for question 3\.4\.4$/;
    const picker = within(card).getByLabelText(
      new RegExp(`^Use a file already attached: .* ${owner.source}`),
    );
    const attach = within(card).getByRole("button", {
      name: new RegExp(`^Attach the chosen file: .* ${owner.source}`),
    });
    expect(attach).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
    // Choosing a file attaches nothing; that takes the button.
    fireEvent.change(picker, { target: { value: "fixture-file" } });
    expect(
      screen.queryByRole("button", {
        name: "Remove fixture.json from question 3.4.4",
      }),
    ).toBeNull();
    fireEvent.click(attach);
    // This request takes one file, so the picker is gone; focus is on the
    // attached file's Remove button instead of lost.
    expect(
      model.levels
        .flatMap((item) => item.assessment.groups)
        .flatMap((group) => group.questions)
        .find(({ id }) => id === "3.4.4")!.response!.evidence!.maxFiles,
    ).toBe(1);
    expect(picker).not.toBeInTheDocument();
    expect(attach).not.toBeInTheDocument();
    expect(document.activeElement).toBe(
      screen.getByRole("button", {
        name: "Remove fixture.json from question 3.4.4",
      }),
    );
    expect(await axe(card)).toHaveNoViolations();
    expect(screen.getByText("Nothing is open for Level 3")).toBeInTheDocument();
    // Stored as one file, referenced from the question.
    await act(
      async () =>
        void (await new Promise((resolve) => setTimeout(resolve, 600))),
    );
    const stored = (await listEvidenceAssessments()).find(
      (item) => item.id === record.id,
    )!;
    expect(stored.evidenceFiles).toEqual(record.evidenceFiles);
    expect(stored.questionProgress["3.4.4"].evidenceIds).toEqual([
      "fixture-file",
    ]);
  });

  it("keeps focus usable where more files can still be attached", async () => {
    const record = completeLevels(
      newEvidenceAssessment(model, profile),
      model,
      3,
    );
    record.evidenceFiles.push({
      ...record.evidenceFiles[0],
      id: "second-file",
      name: "second.json",
      sha256: "1".repeat(64),
    });
    await open(record, 3);
    const card = criterion("3.1.3");
    const owner = "for criterion 3.1.3";
    fireEvent.change(
      within(card).getByLabelText(
        new RegExp(`^Use a file already attached: .* ${owner}$`),
      ),
      { target: { value: "second-file" } },
    );
    fireEvent.click(
      within(card).getByRole("button", {
        name: new RegExp(`^Attach the chosen file: .* ${owner}$`),
      }),
    );
    expect(document.activeElement).toBe(
      screen.getByRole("button", {
        name: "Remove second.json from criterion 3.1.3",
      }),
    );
    // The other stored file is still on offer, with nothing chosen.
    expect(
      within(card).getByLabelText(
        new RegExp(`^Use a file already attached: .* ${owner}$`),
      ),
    ).toHaveValue("");
  });

  it("refers to a shared question without rewriting the page address", async () => {
    // No question is shared in the 1.1.0 draft, so link one to two criteria.
    const shared = structuredClone(model);
    shared.levels
      .find((item) => item.number === 1)!
      .criteria.items.find(({ id }) => id === "1.1.2")!
      .assessmentQuestionIds!.push("1.2.1");
    jest.mocked(loadEvidenceModel).mockResolvedValueOnce(shared);
    const before = window.location.href;
    await open(newEvidenceAssessment(model, profile), 1);
    const second = criterion("1.1.2");
    // The form is shown once, under the first criterion that links it.
    expect(within(second).queryByText(/Which quantum-safe/)).toBeNull();
    expect(
      within(criterion("1.1.1")).getByText(/Which quantum-safe/),
    ).toBeInTheDocument();
    expect(
      within(second).getByText(
        /Question 1\.2\.1 is answered under criterion 1\.1\.1\./,
      ),
    ).toBeInTheDocument();
    expect(await axe(second)).toHaveNoViolations();

    fireEvent.click(
      within(second).getByRole("link", { name: "Go to question 1.2.1" }),
    );
    await frame();
    expect(window.location.href).toBe(before);
    expect(document.activeElement?.closest("li")).toBe(
      within(criterion("1.1.1")).getByText("1.2.1").closest("li"),
    );
  });
});
