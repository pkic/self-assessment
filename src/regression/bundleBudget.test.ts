// Gate 9: bundle budget. Checks dist/self-assessment.js from a production
// build (`NODE_OPTIONS=--max_old_space_size=4096 npm run build`) and skips
// when dist/ is absent, as it is in the plain test job.
import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { REPO_ROOT } from "./harness";

// Size of the production bundle (drafts off). It was 5,063,416 bytes on main at
// 6236f0f (widget 2.0.1); the PQCMM assessment (#169) adds pdf-lib, the PQCMM
// validators, model and screens (6,269,363 bytes, an accepted growth of
// 23.8 %); moving PQCMM into the shared shell took 7,115 bytes off.
// Raise it deliberately, in the commit that makes the bundle bigger.
const BASELINE_BYTES = 6_262_248;
const MARGIN = 0.01;

const bundle = join(REPO_ROOT, "dist", "self-assessment.js");
const built = existsSync(bundle);
const check = built ? it : it.skip;

describe("production bundle", () => {
  check("stays within the size budget", () => {
    const size = statSync(bundle).size;
    const budget = Math.floor(BASELINE_BYTES * (1 + MARGIN));
    if (size > budget) {
      throw new Error(
        `dist/self-assessment.js is ${size} bytes, ${size - BASELINE_BYTES} more than the ` +
          `recorded ${BASELINE_BYTES} and over the budget of ${budget}. ` +
          "If the growth is intended, update BASELINE_BYTES in this file.",
      );
    }
  });

  check(
    "is a UMD bundle named SelfAssessment that registers the element",
    () => {
      const text = readFileSync(bundle, "utf8");
      const head = text.slice(0, 600);
      expect(head).toContain("exports.SelfAssessment=");
      expect(head).toContain("define.amd");
      expect(head).toMatch(/\w\.SelfAssessment=/);
      expect(text).toMatch(/customElements\.define\("self-assessment"/);
    },
  );
});
