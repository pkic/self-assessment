import "fake-indexeddb/auto";
import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import { EvidenceAssessment } from "./EvidenceAssessment";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { listEvidenceAssessments, saveEvidenceAssessment } from "./storage";
import { completeLevels } from "./testFixtures";
import type { EvidenceAssessmentRecord } from "./types";

jest.mock("./pdf", () => ({ downloadEvidenceAssessmentPdf: jest.fn() }));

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
    const picker = within(criterion("3.1.3")).getByLabelText(
      /^Use a file already attached: .* for question 3\.4\.4$/,
    );
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.change(picker, { target: { value: "fixture-file" } });
    expect(
      screen.getByRole("button", {
        name: "Remove fixture.json from question 3.4.4",
      }),
    ).toBeInTheDocument();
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
});
