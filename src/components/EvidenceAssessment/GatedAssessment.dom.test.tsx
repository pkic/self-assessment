import "fake-indexeddb/auto";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import { parseAssessmentProfile } from "../../assessment-engine/profile";
import { getBundledAssessmentModelYaml } from "../../defaults/assessmentModels";
import { getBundledAssessmentProfileYaml } from "../../defaults/assessmentProfiles";
import App from "../../App";
import { newEvidenceAssessment } from "./machine";
import { parseEvidenceModel } from "./model";
import { saveEvidenceAssessment } from "./storage";
import { completeLevels, completePqcmmSubject } from "./testFixtures";
import type { EvidenceAssessmentRecord } from "./types";

jest.mock("./pdf", () => ({ downloadEvidenceAssessmentPdf: jest.fn() }));
// The weighted assessment is not under test here and pulls in the chart
// and PDF renderers.
jest.mock("../Assessment/Assessment", () => ({ Assessment: () => null }));

const model = parseEvidenceModel(
  getBundledAssessmentModelYaml("pqcmm", "1.1.0")!,
);
const profile = parseAssessmentProfile(
  getBundledAssessmentProfileYaml("pqcmm-self-assessment", "1.1.0")!,
);

const STATEMENT = "A beta release offers ML-KEM-768.";

/** Mounts the widget for PQCMM 1.1.0 through App, as a host page does. */
const mount = async (record?: EvidenceAssessmentRecord) => {
  if (record) await saveEvidenceAssessment(record);
  const view = render(
    <App
      dataUrl={null}
      referencesUrl={null}
      model="pqcmm"
      modelVersion="1.1.0"
    />,
  );
  await screen.findByRole("navigation", { name: "Assessment sections" });
  return view;
};
const tabs = () =>
  screen.getByRole("navigation", { name: "Assessment sections" });
const openTab = (name: RegExp) =>
  fireEvent.click(within(tabs()).getByRole("button", { name }));
const panel = () =>
  document.querySelector(".pkimm-categories-container") as HTMLElement;
const rail = () =>
  document.querySelector(".pkimm-chart-container") as HTMLElement;
const criterion = (id: string) =>
  within(panel()).getByRole("article", {
    name: new RegExp(`^Criterion ${id.replace(/\./g, "\\.")}:`),
  });
// The header's privacy chip (shared with the weighted assessment, whose
// markup is pinned) carries an aria-label on a plain span, so the scan
// covers the tab strip, the panel and the rail.
const scan = async () => {
  for (const part of [tabs(), panel(), rail()]) {
    expect(await axe(part)).toHaveNoViolations();
  }
};
const frame = () =>
  new Promise((resolve) => window.requestAnimationFrame(resolve));
/** A record that reports the whole baseline. */
const reported = (levels: number): EvidenceAssessmentRecord => {
  const record = completeLevels(
    newEvidenceAssessment(model, profile),
    model,
    levels,
  );
  completePqcmmSubject(record);
  record.criterionProgress["0.1.4"].evidenceStatement = STATEMENT;
  return record;
};

describe("PQCMM in the assessment shell", () => {
  it("uses the shell: header, one tab per level, Continue and the rail", async () => {
    const { container } = await mount();
    expect(
      within(tabs())
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual([
      "Subject",
      "0 Baseline",
      "1 Initial",
      "2 Foundational",
      "3 Advanced",
      "4 Managed",
      "5 Optimized",
      "Report",
      "Assessments",
    ]);
    const header = container.querySelector(".pkimm-main-header")!;
    expect(header.querySelector(".pkimm-privacy-chip")).not.toBeNull();
    expect(header.querySelector(".pkimm-editing-chip")).toHaveTextContent(
      /^PQCMM 1\.1\.0/,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Subject" }),
    ).toBeInTheDocument();
    await scan();

    fireEvent.click(
      screen.getByRole("button", { name: "Continue to 0 Baseline" }),
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Baseline" }),
    ).toBeInTheDocument();
    expect(document.activeElement).toBe(panel());
    expect(
      screen.getByRole("button", { name: "Continue to 1 Initial" }),
    ).toBeInTheDocument();
    // Nothing of the former second application is left on the page.
    expect(
      container.querySelector("[class*='evidence-assessment-layout']"),
    ).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("establishes Level 0 by what is reported, without a conclusion", async () => {
    await mount();
    openTab(/^0 Baseline/);
    expect(
      screen.getByRole("heading", { name: "What establishes Level 0" }),
    ).toBeInTheDocument();
    // No Met / Partial / Not met at the baseline, and nothing preset.
    expect(within(panel()).queryByRole("radio")).toBeNull();
    expect(within(panel()).queryByText("Your conclusion")).toBeNull();
    expect(within(panel()).getAllByText("Missing")).toHaveLength(2);
    expect(
      within(panel()).getByText(
        /^Still missing on the Subject tab: Product or service, Product version or release/,
      ),
    ).toBeInTheDocument();
    expect(
      within(rail()).getByRole("heading", { name: "No level established" }),
    ).toBeInTheDocument();
    await scan();

    fireEvent.change(screen.getByLabelText("Statement for 0.1.4"), {
      target: { value: STATEMENT },
    });
    expect(within(panel()).getAllByText("Missing")).toHaveLength(1);
    expect(
      within(panel()).getByText(/^Level 0 is not established yet: subject \(/),
    ).toBeInTheDocument();
    expect(
      within(rail()).getByRole("heading", { name: "No level established" }),
    ).toBeInTheDocument();
  });

  it("marks the baseline tab once the subject and the statement are given", async () => {
    await mount(reported(0));
    openTab(/^0 Baseline/);
    expect(
      within(panel()).getByText("Level 0 is established."),
    ).toBeInTheDocument();
    expect(
      within(tabs()).getByRole("button", {
        name: /^0 Baseline ?, established$/,
      }),
    ).toBeInTheDocument();
    expect(
      within(tabs()).getByRole("button", { name: /^Subject ?, complete$/ }),
    ).toBeInTheDocument();
    expect(
      within(rail()).getByRole("heading", { name: "Level 0 · Baseline" }),
    ).toBeInTheDocument();
  });

  it("does not count a preset baseline that nobody reported", async () => {
    // New records still carry the profile's default baseline status.
    const record = newEvidenceAssessment(model, profile);
    expect(record.criterionProgress["0.1.3"].status).toBe("met");
    await mount(record);
    expect(
      within(rail()).getByRole("heading", { name: "No level established" }),
    ).toBeInTheDocument();
    expect(within(rail()).getByText("Open items: 4")).toBeInTheDocument();
  });

  it("opens a report-detail question in place, folded until asked for", async () => {
    await mount();
    openTab(/^0 Baseline/);
    const detail = within(panel())
      .getByText(/^Is a Software Bill of Materials/)
      .closest("details")!;
    expect(detail).not.toHaveAttribute("open");
    expect(
      within(detail).getByText("Report detail, optional"),
    ).toBeInTheDocument();
    fireEvent.click(detail.querySelector("summary")!);
    detail.open = true;
    // The form is in the page, inside the disclosure: no side panel.
    expect(within(detail).getByLabelText("SBOM or CBOM available")).toHaveRole(
      "combobox",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await scan();
  });

  it("shows questions in place per group, then the conclusion with its blockers", async () => {
    const record = reported(5);
    record.questionProgress["5.2.2"].values.silentFallbackObserved = "yes";
    delete record.questionProgress["5.2.3"].values.deploymentModes;
    await mount(record);
    openTab(/^5 Optimized/);
    const group = within(panel()).getByRole("region", {
      name: "Default Configuration",
    });
    // Three questions of the group, then the criterion they decide.
    const order = Array.from(group.querySelectorAll(":scope > article")).map(
      (card) => card.getAttribute("aria-labelledby"),
    );
    expect(order).toEqual([
      "question-5.2.1",
      "question-5.2.2",
      "question-5.2.3",
      "criterion-5.1.1",
    ]);
    const card = criterion("5.1.1");
    expect(within(card).getByText("Met, not yet supported")).toBeVisible();
    expect(
      within(card).getByText("This does not count as Met yet. Still open:")
        .nextElementSibling,
    ).toHaveTextContent(
      /5\.2\.2 .+: "Yes" does not support the criterion.*5\.2\.3 .+/,
    );
    const question = group.querySelector(
      "[aria-labelledby='question-5.2.2']",
    ) as HTMLElement;
    expect(within(question).getByText("Does not support")).toBeInTheDocument();
    // Guidance stays folded to its first sentence.
    openTab(/^1 Initial/);
    expect(
      within(panel())
        .getByText("More guidance for question 1.2.1")
        .closest("details"),
    ).not.toHaveAttribute("open");
    await scan();
  });

  it("keeps one open-items list in the rail that leads to each control", async () => {
    const record = reported(2);
    delete record.questionProgress["1.2.2"].values.releaseIdentifier;
    record.criterionProgress["2.1.2"].evidenceStatement = "";
    await mount(record);
    // The staircase shows the goal and each level's state.
    const stairs = within(rail()).getByRole("list", {
      name: "Maturity levels",
    });
    expect(within(stairs).getAllByRole("button")).toHaveLength(6);
    expect(
      within(rail()).getByRole("heading", { name: "Level 0 · Baseline" }),
    ).toBeInTheDocument();
    const list = within(rail()).getByRole("list", {
      name: "Open before Level 1 is established",
    });
    const items = within(list).getAllByRole("button");
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Level 1, criterion 1\.1\.1: 1\.2\.2 .+/),
    ]);
    await scan();

    fireEvent.click(items[0]);
    await frame();
    expect(
      screen.getByRole("heading", { level: 2, name: "Initial" }),
    ).toBeInTheDocument();
    expect(document.activeElement?.closest("article")).toHaveAttribute(
      "aria-labelledby",
      "question-1.2.2",
    );
    expect(document.activeElement).toHaveValue("");

    // A step of the staircase opens that level's tab.
    fireEvent.click(
      within(stairs).getByRole("button", { name: /^Level 2 Foundational/ }),
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Foundational" }),
    ).toBeInTheDocument();
  });

  it("attaches a file that is already in the assessment", async () => {
    const record = reported(3);
    record.questionProgress["3.4.4"].evidenceIds = [];
    await mount(record);
    openTab(/^3 Advanced/);
    const card = panel().querySelector(
      "[aria-labelledby='question-3.4.4']",
    ) as HTMLElement;
    fireEvent.change(
      within(card).getByLabelText(
        /^Use a file already attached: .* for question 3\.4\.4$/,
      ),
      { target: { value: "fixture-file" } },
    );
    fireEvent.click(
      within(card).getByRole("button", {
        name: /^Attach the chosen file: .* for question 3\.4\.4$/,
      }),
    );
    expect(
      screen.getByRole("button", {
        name: "Remove fixture.json from question 3.4.4",
      }),
    ).toBeInTheDocument();
  });

  it("keeps export and the saved assessments on their own tabs", async () => {
    await mount(reported(1));
    openTab(/^Report$/);
    expect(
      screen.getByRole("button", { name: "Download PDF report" }),
    ).toBeEnabled();
    expect(
      screen.getByText(/^Level reached: Level 1 · Initial\./),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Continue to/ })).toBeNull();
    await scan();
    openTab(/^Assessments$/);
    expect(
      screen.getByRole("button", { name: "New assessment" }),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Import PQCMM assessment JSON"),
    ).toHaveAttribute("type", "file");
    await scan();
  });
});
