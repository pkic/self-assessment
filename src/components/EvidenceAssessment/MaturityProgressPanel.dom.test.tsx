import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "jest-axe";
import { MaturityProgressPanel } from "./MaturityProgressPanel";
import type { GatedMaturityScore } from "../../assessment-engine/methodologies/cumulativeGates";
import type { OpenItem } from "./walkthrough";

const score: GatedMaturityScore = {
  achievedLevel: 0,
  nextLevel: 1,
  criteriaMet: 1,
  criteriaTotal: 4,
  questionsAnswered: 0,
  questionsTotal: 0,
  questionFindingCounts: {},
  evidenceFiles: 0,
  levelResults: [
    { level: 0, met: true, criteriaMet: 1, criteriaTotal: 1, blockers: [] },
    {
      level: 1,
      met: false,
      criteriaMet: 0,
      criteriaTotal: 3,
      blockers: ["1.1.1: not-assessed", "1.1.2: evidence is required"],
    },
  ],
};
const openItems: OpenItem[] = [
  { level: 1, criterionId: "1.1.1", kind: "conclusion", label: "Conclusion" },
  {
    level: 1,
    criterionId: "1.1.2",
    kind: "criterion-evidence",
    label: "Evidence statement or file",
  },
];

describe("MaturityProgressPanel", () => {
  it("shows the staircase, the level reached and what is open for the next", async () => {
    const onSelectLevel = jest.fn();
    const onOpenItem = jest.fn();
    const { container } = render(
      <MaturityProgressPanel
        levels={[
          { number: 0, name: "Baseline" },
          { number: 1, name: "Initial" },
        ]}
        score={score}
        findings={[]}
        scoringRule="Cumulative."
        selectedLevel={null}
        onSelectLevel={onSelectLevel}
        openItems={openItems}
        onOpenItem={onOpenItem}
      />,
    );
    expect(container.querySelector(".pkimm-staircase")).not.toBeNull();
    expect(container.querySelector("[class*='evidence-']")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Level 0 · Baseline" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Next: Level 1 · Initial")).toBeInTheDocument();
    expect(screen.getByText("Open items: 2")).toBeInTheDocument();
    const list = screen.getByRole("list", {
      name: "Open before Level 1 is established",
    });
    fireEvent.click(
      within(list).getByRole("button", {
        name: "Level 1, criterion 1.1.2: Evidence statement or file",
      }),
    );
    expect(onOpenItem).toHaveBeenCalledWith(openItems[1]);
    fireEvent.click(
      screen.getByRole("button", {
        name: /^Level 1 Initial: .*Show this level\.$/,
      }),
    );
    expect(onSelectLevel).toHaveBeenCalledWith(1);
    expect(await axe(container)).toHaveNoViolations();
  });
});
