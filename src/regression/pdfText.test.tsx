// Gate 6: text layer of each report tier for the full fixture, rendered
// through the real @react-pdf pipeline, plus page count and a layout digest
// per page (text runs with positions rounded to 2 pt).
import React from "react";
import { PdfDocument } from "../utils/pdf/CoreReportDocument";
import { ReportDocument } from "../utils/pdf/ReportDocument";
import { resolveSections } from "../utils/pdf/sections/registry";
import { renderPdfPageItems, type PdfTextItem } from "../test-utils/pdfText";
import {
  fullFixture,
  toSelfProps,
  toSectionContext,
} from "../test-utils/reportFixtures";
import { APP_VERSION } from "../version";
import { expectGolden, sha256 } from "./harness";

// The header and footer print the local date and time of generation and the
// widget version; both are masked so the golden holds in any time zone and
// across a version bump.
const STAMP = /[A-Z][a-z]+ \d{1,2}(st|nd|rd|th), \d{4} \d{1,2}:\d{2} [AP]M/g;
const mask = (s: string): string =>
  s.replace(STAMP, "{generated}").split(APP_VERSION).join("{version}");

const pageText = (items: PdfTextItem[]): string => {
  let lastY: number | undefined;
  let text = "";
  for (const item of items) {
    text +=
      lastY === undefined || lastY === item.y ? item.str : `\n${item.str}`;
    lastY = item.y;
  }
  return mask(text);
};

const round2 = (n: number): number => Math.round(n / 2) * 2;
const layoutDigest = (items: PdfTextItem[]): string => {
  const stamped = new Set(
    items.filter((i) => mask(i.str) !== i.str).map((i) => round2(i.y)),
  );
  const runs = items
    .filter((i) => i.str.trim() !== "" && !stamped.has(round2(i.y)))
    .map((i) => `${round2(i.x)},${round2(i.y)} ${i.str}`);
  return `${String(runs.length).padStart(3)} runs  ${sha256(runs.join("\n")).slice(0, 16)}`;
};

const TITLES = {
  attestation: "Attestation Report",
  assessment: "Assessment Report",
  detailed: "Detailed Report",
} as const;

const documentFor = (tier: "self" | keyof typeof TITLES) => {
  if (tier === "self") return <PdfDocument {...toSelfProps(fullFixture)} />;
  const ctx = toSectionContext(fullFixture, {
    reportTitle: TITLES[tier],
    tier,
  });
  return <ReportDocument ctx={ctx} sections={resolveSections(tier)} />;
};

const TIERS = ["self", "attestation", "assessment", "detailed"] as const;

describe("PDF text layer, full fixture", () => {
  const rendered = new Map<string, PdfTextItem[][]>();
  beforeAll(async () => {
    for (const tier of TIERS) {
      rendered.set(tier, await renderPdfPageItems(documentFor(tier)));
    }
  }, 240000);

  it.each(TIERS)("%s report text matches its golden", (tier) => {
    const text = rendered
      .get(tier)!
      .map((p, i) => `---- page ${i + 1} ----\n${pageText(p)}`)
      .join("\n");
    expectGolden(`pdf.${tier}.txt`, text);
  });

  it("page counts and layout digests match the golden", () => {
    const layout = TIERS.flatMap((tier) => {
      const pages = rendered.get(tier)!;
      return [
        `## ${tier}: ${pages.length} pages`,
        ...pages.map(
          (p, i) => `page ${String(i + 1).padStart(2)}: ${layoutDigest(p)}`,
        ),
        "",
      ];
    });
    expectGolden("pdf.layout.txt", layout.join("\n"));
  });
});
