import {
  DEFAULT_SHELL_CAPABILITIES,
  type ShellCapabilities,
} from "../../assessment-engine/capabilities";

export interface ContentTab {
  id: string;
  label: string;
  /** A state mark shown on the tab, with the words read out for it. */
  state?: { kind: "established" | "progress"; label: string };
}

/** A tab the methodology supplies: a module, a level, a subject form. */
export interface SectionTab {
  id: string;
  name: string;
  state?: ContentTab["state"];
}

// The ordered CONTENT tabs (meta tabs Extensions/Assessments excluded),
// matching the tab strip's content group exactly. The sections come from the
// methodology; the tabs around them are offered when the profile's
// capabilities enable them.
export function getContentTabs(
  sections: SectionTab[],
  fullMode: boolean,
  capabilities: ShellCapabilities = DEFAULT_SHELL_CAPABILITIES,
): ContentTab[] {
  const tabs: ContentTab[] = [];
  if (capabilities.overviewTab)
    tabs.push({ id: "overview", label: "Overview" });
  if (fullMode && capabilities.scopeTab) {
    tabs.push({ id: "scope", label: "Scope" });
  }
  if (fullMode && capabilities.workspaceTab) {
    tabs.push({ id: "workspace", label: "Workspace" });
  }
  for (const section of sections) {
    tabs.push(
      section.state
        ? { id: section.id, label: section.name, state: section.state }
        : { id: section.id, label: section.name },
    );
  }
  if (fullMode && capabilities.actionPlansTab) {
    tabs.push({ id: "action-plans", label: "Action plans" });
  }
  if (fullMode && capabilities.evaluationTab) {
    tabs.push({ id: "evaluation", label: "Evaluation" });
  }
  tabs.push({ id: "report", label: "Report" });
  return tabs;
}

// The meta tabs, pushed to the end of the strip.
export function getMetaTabs(
  capabilities: ShellCapabilities = DEFAULT_SHELL_CAPABILITIES,
): ContentTab[] {
  const tabs: ContentTab[] = [];
  if (capabilities.extensionsTab) {
    tabs.push({ id: "extensions", label: "Extensions" });
  }
  tabs.push({ id: "assessments", label: "Assessments" });
  return tabs;
}

// The next content tab after currentTab, or null when currentTab is the last
// content tab (Report) or is not a content tab (a meta tab / unknown / null).
export function getNextContentTab(
  currentTab: string | null,
  sections: SectionTab[],
  fullMode: boolean,
  capabilities: ShellCapabilities = DEFAULT_SHELL_CAPABILITIES,
): ContentTab | null {
  const tabs = getContentTabs(sections, fullMode, capabilities);
  const idx = tabs.findIndex((t) => t.id === currentTab);
  if (idx === -1) return null;
  return tabs[idx + 1] ?? null;
}
