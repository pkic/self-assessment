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
    return card.querySelector("textarea");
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
