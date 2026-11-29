import React from "react";
import type { OpenItem } from "./walkthrough";

const CONTROLS = "input:not([type='file']), select, textarea, button";

/**
 * The control an open item points at: the field, attach button, evidence
 * statement or conclusion it names, or failing that the first control of its
 * question or criterion.
 */
export const openItemControl = (
  root: ParentNode,
  item: OpenItem,
  fieldLabel?: string,
): HTMLElement | null => {
  const heading = root.querySelector(
    item.questionId
      ? `[id="question-${item.questionId}"]`
      : `[id="criterion-${item.criterionId}"]`,
  );
  const card = heading?.closest("li, article");
  if (!card) return null;
  if (item.kind === "conclusion") {
    const radios = `input[name="status-${item.criterionId}"]`;
    return card.querySelector(`${radios}:checked, ${radios}`);
  }
  if (item.kind === "criterion-evidence") {
    return card.querySelector(".evidence-criterion__evidence textarea");
  }
  if (item.kind === "file") {
    return card.querySelector("button[aria-label^='Attach files']");
  }
  const labelled = fieldLabel
    ? Array.from(card.querySelectorAll("label, fieldset")).find((element) =>
        element.textContent?.trim().startsWith(fieldLabel),
      )
    : undefined;
  return (labelled ?? card).querySelector(CONTROLS);
};

interface Props {
  level: number;
  items: OpenItem[];
  onOpen: (item: OpenItem) => void;
}

/**
 * Everything still open before the shown level is established, the levels
 * below it included. Each entry leads to the control that closes it.
 */
export const OpenItemsList: React.FC<Props> = ({ level, items, onOpen }) => (
  <details className="evidence-assessment-methodology">
    <summary>
      {items.length === 0
        ? `Nothing is open for Level ${level}`
        : `Open before Level ${level} is established: ${items.length}`}
    </summary>
    {items.length > 0 ? (
      <ol>
        {items.map((item) => (
          <li key={`${item.criterionId}-${item.kind}-${item.label}`}>
            <a
              href={`#${item.questionId ? "question" : "criterion"}-${item.questionId ?? item.criterionId}`}
              onClick={(event) => {
                event.preventDefault();
                onOpen(item);
              }}
            >
              Level {item.level}, criterion {item.criterionId}: {item.label}
            </a>
          </li>
        ))}
      </ol>
    ) : null}
  </details>
);
