// Gate 2b: --pkimm-* custom properties and their defaults.
// Gate 3: compiled CSS, a digest per stylesheet plus the full text of the
// shared primitives (src/components/ui), so a restyle cannot pass silently.
import { readFileSync } from "fs";
import { expectGolden, sha256 } from "./harness";
import { compileStyles, sourceFiles, rel } from "./styles";

const styles = compileStyles();

describe("design tokens", () => {
  it("declared defaults and undeclared references match the golden", () => {
    const declared: string[] = [];
    const names = new Set<string>();
    const used = new Map<string, Set<string>>();
    const use = (name: string, where: string) =>
      used.set(name, (used.get(name) ?? new Set()).add(where));
    for (const [file, css] of styles) {
      let selector = "";
      for (const line of css.split("\n")) {
        if (line.endsWith("{")) selector = line.slice(0, -1).trim();
        const decl = /^\s*(--pkimm-[\w-]+):\s*(.*);$/.exec(line);
        if (decl) {
          names.add(decl[1]);
          declared.push(`${decl[1]}: ${decl[2]}  [${selector} | ${file}]`);
        }
        for (const m of line.matchAll(
          /var\((--pkimm-[\w-]+)(?:,\s*([^)]*))?/g,
        )) {
          use(m[1], `css${m[2] ? ` fallback ${m[2].trim()}` : ""}`);
        }
      }
    }
    for (const file of sourceFiles(/\.tsx?$/)) {
      if (/\.test\.tsx?$/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/["'`](--pkimm-[a-z0-9-]+)["'`]/g)) {
        use(m[1], rel(file));
      }
    }
    const undeclared = [...used]
      .filter(([name]) => !names.has(name))
      .map(([name, where]) => `${name}  [${[...where].sort().join("; ")}]`);
    expectGolden(
      "tokens.txt",
      [
        `## declared (${declared.length})`,
        ...declared.sort(),
        "",
        `## referenced but never declared (${undeclared.length})`,
        ...undeclared.sort(),
      ].join("\n"),
    );
  });
});

describe("compiled CSS", () => {
  it("digest per stylesheet matches the golden", () => {
    const rows = [...styles].map(([file, css]) => {
      const rules = (css.match(/\{$/gm) ?? []).length;
      return `${sha256(css).slice(0, 16)}  ${String(css.length).padStart(6)} bytes  ${String(rules).padStart(3)} rules  ${file}`;
    });
    expectGolden("css.digests.txt", rows.join("\n"));
  });

  it("shared primitives compile to the golden text", () => {
    const text = [...styles]
      .filter(([file]) => file.startsWith("src/components/ui/"))
      .map(([file, css]) => `/* ${file} */\n${css}`)
      .join("\n");
    expectGolden("css.primitives.txt", text);
  });
});
