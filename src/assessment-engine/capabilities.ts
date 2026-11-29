// Which tabs the assessment shell offers for a methodology. The tab strip
// and the Continue button read these switches and never ask which model is
// loaded.
//
// They decide the tab list and nothing else. The tab bodies, the target
// switch, the guards that leave a tab when the view changes and session
// resume are not gated by them yet: a component that turns one off must not
// render that tab's content either (the gated assessment does not), and the
// weighted assessment has them all on.

export interface ShellCapabilities {
  /** The Overview tab. */
  overviewTab: boolean;
  /** The Scope tab. */
  scopeTab: boolean;
  /** The Workspace tab. */
  workspaceTab: boolean;
  /** The Action plans tab. */
  actionPlansTab: boolean;
  /** The Evaluation tab. */
  evaluationTab: boolean;
  /** The Extensions meta tab. */
  extensionsTab: boolean;
}

/** What a profile gets when it says nothing: everything the shell has. */
export const DEFAULT_SHELL_CAPABILITIES: ShellCapabilities = {
  overviewTab: true,
  scopeTab: true,
  workspaceTab: true,
  actionPlansTab: true,
  evaluationTab: true,
  extensionsTab: true,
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
    extensionsTab: false,
  },
};

export const shellCapabilities = (methodology: {
  strategy: string;
}): ShellCapabilities => ({
  ...DEFAULT_SHELL_CAPABILITIES,
  ...STRATEGY_DEFAULTS[methodology.strategy],
});
