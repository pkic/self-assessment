// Gate 1: outline golden per tab view (Self and Full) for three fixtures.
import { walkViews } from "./walkViews";
import { expectGolden, type FixtureName } from "./harness";
import { APP_VERSION } from "../version";
import { outline, cardCounts, lineDelta } from "./outline";

// The empty fixture pins every view. The partial fixture adds rated Self
// views and the full fixture adds populated Full views; their other views
// would repeat the same structure.
const MODES: Record<string, string[]> = {
  empty: ["self", "full"],
  partial: ["self"],
  full: ["full"],
};

const outlineOf = async (fixture: FixtureName): Promise<string> => {
  const out: string[] = [];
  let shellBase: string[] = [];
  let baseMode = "";
  await walkViews(fixture, ({ key, root, panel }) => {
    const mode = key.split(" / ")[0];
    if (!MODES[fixture].includes(mode)) return;
    const shell = outline(root, panel ?? undefined);
    out.push(`## ${key}`);
    if (mode !== baseMode) {
      baseMode = mode;
      shellBase = shell;
      out.push("shell:", ...shell.map((l) => `  ${l}`));
    } else {
      out.push(
        "shell (difference from this mode's first view):",
        ...lineDelta(shellBase, shell).map((l) => `  ${l}`),
      );
    }
    out.push("panel:");
    if (panel) {
      out.push(...outline(panel).map((l) => `  ${l}`));
      out.push(`cards: ${cardCounts(panel) || "none"}`);
    }
    out.push("");
  });
  // The chart corner prints the widget version; keep a version bump quiet.
  return out.join("\n").split(`Version: ${APP_VERSION}`).join("Version: {v}");
};

describe("outline of every tab view", () => {
  it.each(["empty", "partial", "full"] as const)(
    "%s fixture matches its golden",
    async (fixture) => {
      expectGolden(`outline.${fixture}.txt`, await outlineOf(fixture));
    },
    60000,
  );
});
