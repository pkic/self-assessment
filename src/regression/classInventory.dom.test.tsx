// Gate 2a: every CSS class name that can appear in the widget's DOM.
import { walkViews } from "./walkViews";
import { expectGolden } from "./harness";
import { compileStyles, cssClasses, sourceClassLiterals } from "./styles";

// FontAwesome's own classes are not part of the widget's surface.
const THIRD_PARTY = /^(fa-|svg-inline--fa$|fa$)/;

it("class inventory matches its golden", async () => {
  const rendered = new Set<string>();
  for (const fixture of ["empty", "partial", "full"] as const) {
    await walkViews(fixture, ({ root }) => {
      root.querySelectorAll("[class]").forEach((el) => {
        el.classList.forEach((c) => rendered.add(c));
      });
    });
  }
  const styled = new Set<string>();
  for (const css of compileStyles().values()) {
    cssClasses(css).forEach((c) => styled.add(c));
  }
  const literal = sourceClassLiterals();
  const all = [...new Set([...rendered, ...styled, ...literal])]
    .filter((c) => !THIRD_PARTY.test(c))
    .sort();
  const row = (c: string) =>
    `${c} ${rendered.has(c) ? "R" : "-"}${styled.has(c) ? "S" : "-"}${literal.has(c) ? "T" : "-"}`;
  const prefixed = all.filter((c) => c.startsWith("pkimm-"));
  const bare = all.filter((c) => !c.startsWith("pkimm-"));
  expectGolden(
    "classes.txt",
    [
      "# R = rendered in a walked tab view (empty, partial and full fixtures)",
      "# S = used in a selector of the compiled SCSS",
      "# T = pkimm- literal in production TS/TSX (a trailing - or _ is a template prefix)",
      "",
      `## classes without the pkimm- prefix, pinned as they are (${bare.length})`,
      ...bare.map(row),
      "",
      `## pkimm- classes (${prefixed.length})`,
      ...prefixed.map(row),
    ].join("\n"),
  );
}, 120000);
