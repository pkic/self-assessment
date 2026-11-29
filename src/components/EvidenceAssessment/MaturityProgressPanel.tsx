import React, { useMemo } from "react";
import type { GatedMaturityScore } from "../../assessment-engine/methodologies/cumulativeGates";
import {
  buildMaturityGateVisualization,
  type MaturityGateLevel,
} from "../../assessment-engine/visualizations/maturityGates";
import { Button } from "../ui";
import "./MaturityProgressPanel.module.scss";
import type { OpenItem } from "./walkthrough";

export interface ProgressOption {
  value: string;
  label: string;
}

interface Props {
  levels: { number: number; name: string }[];
  score: GatedMaturityScore;
  findings: ProgressOption[];
  /** The levels' states, when the caller adjusts them; else from the score. */
  visualization?: MaturityGateLevel[];
  /** Everything still open before the next level is established. */
  openItems: OpenItem[];
  onOpenItem: (item: OpenItem) => void;
  scoringRule: string;
  selectedLevel: number | null;
  onSelectLevel: (level: number) => void;
}

const maturityToken = (slot: number): string =>
  `var(--pkimm-maturity-level-${slot})`;

/**
 * CSS colour for a level's position on the maturity tokens. A position
 * between two tokens (long scales) blends them, so a host theme still drives
 * every colour.
 */
export const levelColor = (colorIndex: number): string => {
  if (colorIndex <= 0) return "var(--pkimm-text-color-muted)";
  const lower = Math.floor(colorIndex);
  const share = Math.round((colorIndex - lower) * 100);
  if (share === 0) return maturityToken(lower);
  return `color-mix(in oklch, ${maturityToken(lower + 1)} ${share}%, ${maturityToken(lower)})`;
};

/**
 * Text colour that keeps contrast on a filled maturity colour: light text on
 * the neutral and darkest colour, dark text on the brighter ones.
 */
export const levelInk = (colorIndex: number): string =>
  Math.round(colorIndex) <= 1
    ? "var(--pkimm-text-color-light)"
    : "var(--pkimm-text-color-dark)";

export const levelStyleVars = (colorIndex: number): React.CSSProperties =>
  ({
    "--evidence-step-color": levelColor(colorIndex),
    "--evidence-step-ink": levelInk(colorIndex),
  }) as React.CSSProperties;

const levelStyle = (
  level: MaturityGateLevel,
  index: number,
  count: number,
): React.CSSProperties =>
  ({
    ...levelStyleVars(level.colorIndex),
    "--evidence-step-height": `${36 + (64 * index) / Math.max(1, count - 1)}%`,
    "--evidence-step-fill": `${level.status === "established" ? 100 : level.completionPercentage}%`,
  }) as React.CSSProperties;

const stepDescription = (level: MaturityGateLevel): string =>
  `Level ${level.level} ${level.name}: ${level.statusLabel}, ${level.criteriaMet} of ${level.criteriaTotal} criteria met`;

export const useGateVisualization = (
  score: GatedMaturityScore,
  levels: { number: number; name: string }[],
): MaturityGateLevel[] =>
  useMemo(() => buildMaturityGateVisualization(score, levels), [levels, score]);

export const MaturityProgressPanel: React.FC<Props> = ({
  levels,
  score,
  findings,
  visualization: given,
  openItems,
  onOpenItem,
  scoringRule,
  selectedLevel,
  onSelectLevel,
}) => {
  const fromScore = useGateVisualization(score, levels);
  const visualization = given ?? fromScore;
  const claimed = visualization.find(
    (level) => level.level === score.achievedLevel,
  );
  const next = visualization.find((level) => level.level === score.nextLevel);
  const selected = visualization.find((level) => level.level === selectedLevel);
  const findingTotal = findings.reduce(
    (sum, finding) => sum + (score.questionFindingCounts[finding.value] ?? 0),
    0,
  );

  const openLabel = next
    ? `Open before Level ${next.level} is established`
    : "Open items";
  const openList = (
    <details className="pkimm-staircase__open">
      <summary>
        {openItems.length === 0
          ? "Nothing is open"
          : `Open items: ${openItems.length}`}
      </summary>
      {openItems.length > 0 ? (
        <ol aria-label={openLabel}>
          {openItems.map((item) => (
            <li key={`${item.criterionId}-${item.kind}-${item.label}`}>
              <button type="button" onClick={() => onOpenItem(item)}>
                Level {item.level}, criterion {item.criterionId}: {item.label}
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </details>
  );

  return (
    <section
      className="pkimm-staircase"
      aria-labelledby="pkimm-staircase-heading"
    >
      <div
        className="pkimm-staircase__claim"
        style={levelStyleVars(claimed?.colorIndex ?? 0)}
        aria-live="polite"
      >
        <span className="pkimm-staircase__badge" aria-hidden="true">
          {claimed ? claimed.level : "–"}
        </span>
        <div>
          <span className="pkimm-staircase__eyebrow">Level reached</span>
          <h3 id="pkimm-staircase-heading">
            {claimed
              ? `Level ${claimed.level} · ${claimed.name}`
              : "No level established"}
          </h3>
          <p>
            {claimed
              ? "Highest level with every criterion met, including all lower levels."
              : "Report the baseline to establish a level."}
          </p>
        </div>
      </div>

      <ol className="pkimm-staircase__stairs" aria-label="Maturity levels">
        {visualization.map((level, index) => (
          <li
            key={level.level}
            className={`pkimm-staircase__step pkimm-staircase__step--${level.status}`}
            style={levelStyle(level, index, visualization.length)}
          >
            <button
              type="button"
              aria-pressed={selectedLevel === level.level}
              aria-label={`${stepDescription(level)}. Show this level.`}
              title={`Level ${level.level} · ${level.name}`}
              onClick={() => onSelectLevel(level.level)}
            >
              <span className="pkimm-staircase__bar" aria-hidden="true">
                <span className="pkimm-staircase__fill" />
              </span>
              <span className="pkimm-staircase__number" aria-hidden="true">
                {level.level}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {selected ? (
        <p className="pkimm-staircase__selection" aria-hidden="true">
          <span>Showing </span>
          <strong>
            Level {selected.level} · {selected.name}
          </strong>
          <span> · {selected.statusLabel.toLowerCase()}</span>
        </p>
      ) : null}
      <ul className="pkimm-staircase__legend" aria-hidden="true">
        <li className="pkimm-staircase__legend--established">Established</li>
        <li className="pkimm-staircase__legend--progress">In progress</li>
        <li className="pkimm-staircase__legend--open">Not started</li>
      </ul>

      {next ? (
        <div
          className="pkimm-staircase__next"
          style={levelStyleVars(next.colorIndex)}
        >
          <div className="pkimm-staircase__next-heading">
            <strong>
              Next: Level {next.level} · {next.name}
            </strong>
            <span>
              {next.criteriaMet} of {next.criteriaTotal} criteria met
            </span>
          </div>
          <progress
            className="pkimm-staircase__meter"
            aria-label={`Level ${next.level} ${next.name} criteria completion`}
            aria-valuetext={`${next.criteriaMet} of ${next.criteriaTotal} criteria met`}
            max={100}
            value={next.completionPercentage}
          />
          {openList}
          {selectedLevel !== next.level ? (
            <Button size="sm" onClick={() => onSelectLevel(next.level)}>
              Open Level {next.level}
            </Button>
          ) : null}
        </div>
      ) : null}
      {!next && openItems.length > 0 ? openList : null}
      {!next && claimed && openItems.length === 0 ? (
        <p className="pkimm-staircase__complete">Every level is established.</p>
      ) : null}

      <dl className="pkimm-staircase__stats">
        <div>
          <dt>Criteria met</dt>
          <dd>
            {score.criteriaMet}/{score.criteriaTotal}
          </dd>
        </div>
        <div>
          <dt>Questions answered</dt>
          <dd>
            {score.questionsAnswered}/{score.questionsTotal}
          </dd>
        </div>
        <div>
          <dt>Evidence files</dt>
          <dd>{score.evidenceFiles}</dd>
        </div>
      </dl>

      {findings.length > 0 ? (
        <details className="pkimm-staircase__findings">
          <summary>
            <span>Question findings</span>
            <span className="pkimm-staircase__findings-bar" aria-hidden="true">
              {findings.map((finding, index) => {
                const count = score.questionFindingCounts[finding.value] ?? 0;
                return count > 0 ? (
                  <span
                    key={finding.value}
                    className={`pkimm-staircase__finding--${index}`}
                    style={{ flexGrow: count }}
                  />
                ) : null;
              })}
            </span>
            <span>{findingTotal}</span>
          </summary>
          <ul className="pkimm-staircase__finding-list">
            {findings.map((finding, index) => (
              <li key={finding.value}>
                <span
                  className={`pkimm-staircase__swatch pkimm-staircase__finding--${index}`}
                  aria-hidden="true"
                />
                <span>{finding.label}</span>
                <strong>
                  {score.questionFindingCounts[finding.value] ?? 0}
                </strong>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <details className="pkimm-staircase__rule">
        <summary>How the level is calculated</summary>
        <p>{scoringRule}</p>
      </details>
    </section>
  );
};
