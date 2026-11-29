// What the assessment shell offers for a methodology. The shell and its
// shared components read these switches and never ask which model is loaded.

export interface ShellCapabilities {
  /** The Overview tab with the model introduction. */
  overviewTab: boolean;
  /** The Scope tab, where items are taken out of scoring. */
  scopeTab: boolean;
  /** The Workspace tab (contacts, artifacts, checklist, notes). */
  workspaceTab: boolean;
  /** The Action plans tab. */
  actionPlansTab: boolean;
  /** The Evaluation tab with the comparison to a baseline. */
  evaluationTab: boolean;
  /** Extensions: the meta tab and the target switch. */
  extensions: boolean;
}

/** What a profile gets when it says nothing: everything the shell has. */
export const DEFAULT_SHELL_CAPABILITIES: ShellCapabilities = {
  overviewTab: true,
  scopeTab: true,
  workspaceTab: true,
  actionPlansTab: true,
  evaluationTab: true,
  extensions: true,
};

// METHODOLOGY DEFAULTS. This is the one place where capabilities are derived
// from the scoring strategy instead of read from the profile. The profile
// files are owned by their model repositories and carry no capability keys
// yet; once they do (proposed: runtime.capabilities with the member names
// above), read them in shellCapabilities and delete this table.
const STRATEGY_DEFAULTS: Record<string, Partial<ShellCapabilities>> = {
  // A gated model has one way of answering and no weights: taking an item
  // out of scope, declaring a level without answers, and level deltas per
  // category would each be a way around its gates.
  "cumulative-gates": {
    overviewTab: false,
    scopeTab: false,
    workspaceTab: false,
    actionPlansTab: false,
    evaluationTab: false,
    extensions: false,
  },
};

export const shellCapabilities = (methodology: {
  strategy: string;
}): ShellCapabilities => ({
  ...DEFAULT_SHELL_CAPABILITIES,
  ...STRATEGY_DEFAULTS[methodology.strategy],
});
