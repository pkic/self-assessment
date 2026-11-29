// Compiles the widget's SCSS with the locked `sass` (gates 2 and 3).
import * as sass from "sass";
import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";
import { byCodeUnit, REPO_ROOT } from "./harness";

const SRC = join(REPO_ROOT, "src");

export const sourceFiles = (
  ext: RegExp,
  dir = SRC,
  out: string[] = [],
): string[] => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!/^(generated|regression|test-utils)$/.test(e.name)) {
        sourceFiles(ext, p, out);
      }
    } else if (ext.test(e.name)) out.push(p);
  }
  return out.sort(byCodeUnit);
};

export const rel = (file: string): string =>
  relative(REPO_ROOT, file).replace(/\\/g, "/");

/** Compiled CSS per stylesheet (partials excluded), whitespace normalised:
 *  expanded style, no blank lines, no trailing spaces, no comments. */
export const compileStyles = (): Map<string, string> => {
  const out = new Map<string, string>();
  for (const file of sourceFiles(/^[^_].*\.scss$/)) {
    const css = sass
      .compile(file, { style: "expanded", sourceMap: false })
      .css.replace(/\/\*[\s\S]*?\*\//g, "")
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim() !== "")
      .join("\n");
    out.set(rel(file), `${css}\n`);
  }
  return out;
};

/** Every class name used in a selector of the compiled CSS. */
export const cssClasses = (css: string): Set<string> => {
  const classes = new Set<string>();
  for (const line of css.split("\n")) {
    if (!/[{,]$/.test(line)) continue; // selector lines only
    for (const m of line.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classes.add(m[1]);
  }
  return classes;
};

/** `pkimm-…` class literals in production TS/TSX. A template such as
 *  `pkimm-x--${v}` is listed by its fixed prefix (`pkimm-x--`). */
export const sourceClassLiterals = (): Set<string> => {
  const found = new Set<string>();
  for (const file of sourceFiles(/\.tsx?$/)) {
    if (/\.test\.tsx?$/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?<![\w-])pkimm-[a-z0-9_-]+/g)) {
      found.add(m[0]);
    }
  }
  return found;
};
