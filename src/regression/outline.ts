// Compact structural outline of a rendered DOM tree (gate 1). It records
// headings, landmarks, live regions and controls with their accessible name,
// classes and state. Free text, ids, SVG and inline styles are left out.
// Subtrees that repeat a shape already printed in the same view collapse to
// one line: the element, "= #n" (the shape it repeats) and a short hash of
// its full outline, so a change inside any repeated card still fails.
import { byCodeUnit, sha256 } from "./harness";

interface Node {
  desc: string;
  children: Node[];
}

const norm = (s: string | null | undefined, max = 70): string => {
  const t = (s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\d{1,2}:\d{2}\b/g, "HH:MM");
  return t.length > max ? `${t.slice(0, max)}…` : t;
};
const q = (s: string | null | undefined, max?: number): string =>
  JSON.stringify(norm(s, max));

const byIds = (el: Element, ids: string): string =>
  ids
    .split(/\s+/)
    .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "")
    .join(" ");

const NAME_FROM_CONTENT =
  /^(H[1-6]|BUTTON|A|SUMMARY|LABEL|TH|LEGEND|OPTION)$|^(tab|radio|menuitem|option|heading|button|link)$/;

const ownText = (el: Element): string =>
  Array.from(el.childNodes)
    .filter((n) => n.nodeType === 3)
    .map((n) => n.textContent)
    .join(" ");

const accessibleName = (el: Element): string => {
  const label = el.getAttribute("aria-label");
  if (label) return label;
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) return byIds(el, labelledBy);
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
    const id = el.getAttribute("id");
    const forLabel = id
      ? el.ownerDocument.querySelector(`label[for="${id}"]`)
      : null;
    const wrap = forLabel ?? el.closest("label");
    if (wrap) {
      const clone = wrap.cloneNode(true) as Element;
      clone
        .querySelectorAll("input,textarea,select")
        .forEach((c) => c.remove());
      return clone.textContent ?? "";
    }
    return el.getAttribute("title") ?? "";
  }
  if (
    NAME_FROM_CONTENT.test(el.tagName) ||
    NAME_FROM_CONTENT.test(el.getAttribute("role") ?? "")
  ) {
    return el.textContent || el.getAttribute("title") || "";
  }
  return ownText(el);
};

const LANDMARK = /^(NAV|MAIN|ASIDE|HEADER|FOOTER|DIALOG)$/;
const STATES = [
  "aria-pressed",
  "aria-expanded",
  "aria-selected",
  "aria-checked",
  "aria-current",
  "aria-disabled",
  "aria-haspopup",
  "aria-modal",
];

const kindOf = (el: Element): string | null => {
  const tag = el.tagName;
  const role = el.getAttribute("role");
  if (role) return role;
  if (/^H[1-6]$/.test(tag)) return tag.toLowerCase();
  if (tag === "BUTTON") return "button";
  if (tag === "A" && el.hasAttribute("href")) return "link";
  if (tag === "INPUT") return `input:${el.getAttribute("type") ?? "text"}`;
  if (tag === "TEXTAREA" || tag === "SELECT" || tag === "SUMMARY") {
    return tag.toLowerCase();
  }
  if (tag === "DETAILS" || tag === "TABLE") return tag.toLowerCase();
  if (LANDMARK.test(tag)) return tag.toLowerCase();
  const structural =
    el.classList.length > 0 ||
    el.hasAttribute("aria-live") ||
    /^(LI|TR)$/.test(tag) ||
    ownText(el).trim() !== "";
  return structural ? tag.toLowerCase() : null;
};

const describe = (el: Element): string | null => {
  const kind = kindOf(el);
  if (!kind) return null;
  const parts = [kind];
  const name = norm(
    accessibleName(el),
    NAME_FROM_CONTENT.test(el.tagName) ? 70 : 40,
  );
  if (name) parts.push(JSON.stringify(name));
  const classes = Array.from(el.classList).sort(byCodeUnit);
  if (classes.length) parts.push(`.${classes.join(".")}`);
  const input = el as HTMLInputElement;
  if (el.tagName === "INPUT" && /^(checkbox|radio)$/.test(input.type)) {
    if (input.checked) parts.push("checked");
    if (input.indeterminate) parts.push("indeterminate");
  } else if (el.tagName === "INPUT" && input.type === "file") {
    parts.push(`accept=${q(input.accept)}`);
  } else if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
    parts.push(`value=${q(input.value, 40)}`);
  } else if (el.tagName === "SELECT") {
    const select = el as HTMLSelectElement;
    const chosen = select.selectedOptions[0]?.textContent;
    parts.push(`value=${q(chosen, 40)} options=${select.options.length}`);
  } else if (el.tagName === "A") {
    parts.push(`href=${q(el.getAttribute("href"), 90)}`);
  } else if (el.tagName === "TABLE") {
    const head = Array.from(el.querySelectorAll("th")).map((th) =>
      norm(th.textContent, 30),
    );
    const rows = el.querySelectorAll("tbody tr").length;
    parts.push(`cols=${JSON.stringify(head.join("|"))} rows=${rows}`);
  }
  if (el.hasAttribute("disabled")) parts.push("disabled");
  if (el.hasAttribute("open")) parts.push("open");
  if (el.hasAttribute("aria-live")) {
    parts.push(`live=${el.getAttribute("aria-live")}`);
  }
  for (const s of STATES) {
    const v = el.getAttribute(s);
    if (v !== null) parts.push(`${s.slice(5)}=${v}`);
  }
  return parts.join(" ");
};

const flat = (n: Node, depth = 0): string[] => [
  `${"  ".repeat(depth)}${n.desc}`,
  ...n.children.flatMap((c) => flat(c, depth + 1)),
];
const CONTROL = /^(button|tab|radio|menuitem|input|textarea|select|h\d)/;
const RUN = 6;
const strip = (desc: string): string =>
  desc
    .replace(/"(\\.|[^"\\])*"/g, "")
    .replace(/\s+/g, " ")
    .trim();
const sig = (n: Node): string => flat(n).map(strip).join("|");

/** A run of six or more siblings with the same outline apart from their text
 *  keeps its first entry; the rest become one counted, hashed line. Controls and
 *  headings are never folded. */
const foldRuns = (nodes: Node[]): Node[] => {
  const out: Node[] = [];
  for (let i = 0; i < nodes.length;) {
    let j = i + 1;
    const s = sig(nodes[i]);
    if (s && !CONTROL.test(s)) {
      while (j < nodes.length && sig(nodes[j]) === s) j++;
    }
    out.push(nodes[i]);
    if (j - i >= RUN) {
      const rest = nodes.slice(i + 1, j).flatMap((n) => flat(n));
      const hash = sha256(rest.join("\n")).slice(0, 8);
      out.push({
        desc: `… ×${rest.length} more like it ${hash}`,
        children: [],
      });
    } else {
      out.push(...nodes.slice(i + 1, j));
    }
    i = j;
  }
  return out;
};

const build = (el: Element, skip?: Element): Node[] => {
  if (el === skip || el.tagName === "svg" || el.tagName === "SCRIPT") return [];
  // The save-status chip (role="status") changes with write timing: keep
  // the element, drop what it currently says.
  const children =
    el.getAttribute("role") === "status"
      ? []
      : foldRuns(Array.from(el.children).flatMap((c) => build(c, skip)));
  const desc = describe(el);
  return desc ? [{ desc, children }] : children;
};

const shapeOf = (lines: string[]): string =>
  lines
    .map(
      (l) => l.trimStart().split(/[ "]/)[0] + (l.length - l.trimStart().length),
    )
    .join("|");

const MIN_COLLAPSE_LINES = 4;

/** Outline of `root`, leaving out the subtree at `skip`. */
export const outline = (root: Element, skip?: Element): string[] => {
  const seen = new Map<string, number>();
  const emit = (n: Node, depth: number): string[] => {
    const pad = "  ".repeat(depth);
    const lines = flat(n);
    if (lines.length >= MIN_COLLAPSE_LINES) {
      const shape = shapeOf(lines);
      const first = seen.get(shape);
      if (first !== undefined) {
        const hash = sha256(lines.join("\n")).slice(0, 8);
        return [`${pad}${n.desc} = #${first} ${hash}`];
      }
      seen.set(shape, seen.size + 1);
      return [
        `${pad}${n.desc} #${seen.size}`,
        ...n.children.flatMap((c) => emit(c, depth + 1)),
      ];
    }
    return lines.map((l) => pad + l);
  };
  return build(root, skip).flatMap((n) => emit(n, 0));
};

/** "class ×count" for every card-like block class under `root`. */
export const cardCounts = (root: Element): string => {
  const counts = new Map<string, number>();
  root.querySelectorAll("[class]").forEach((el) => {
    el.classList.forEach((c) => {
      if (/card$/.test(c)) counts.set(c, (counts.get(c) ?? 0) + 1);
    });
  });
  return [...counts]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([c, n]) => `${c} ×${n}`)
    .join(", ");
};

/** Lines of `lines` missing from `base` ("+") and the reverse ("-"). */
export const lineDelta = (base: string[], lines: string[]): string[] => {
  const count = (xs: string[]) => {
    const m = new Map<string, number>();
    xs.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1));
    return m;
  };
  const b = count(base);
  const l = count(lines);
  const out: string[] = [];
  for (const [x, n] of b) if ((l.get(x) ?? 0) < n) out.push(`- ${x.trim()}`);
  for (const [x, n] of l) if ((b.get(x) ?? 0) < n) out.push(`+ ${x.trim()}`);
  return out;
};
