import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { evidenceCriterionPolicy } from "../../assessment-engine/profile";
import type { GatedCriterionResult } from "../../assessment-engine/methodologies/cumulativeGates";
import { questionFindingsExplicit } from "./assessmentView";
import { ChoiceGroup } from "./ChoiceGroup";
import type { AssessmentProfileData } from "../../assessment-engine/types";
import { Button, Card, TextArea } from "../ui";
import { criterionLabel } from "./criterionLabel";
import { EvidenceAttachments } from "./EvidenceAttachments";
import { QuestionResponseFields } from "./QuestionResponseFields";
import {
  emptyQuestionProgress,
  questionResponseIssues,
  responseDefinition,
} from "./questionResponse";
import {
  nonSupportingAnswers,
  splitGuidance,
  type OpenItem,
} from "./walkthrough";
import type {
  AssessmentEvidenceFile,
  EvidenceCriterion,
  EvidenceCriterionProgress,
  EvidenceQuestion,
  EvidenceQuestionGroup,
  EvidenceQuestionProgress,
} from "./types";

type CriterionPolicy = ReturnType<typeof evidenceCriterionPolicy> | undefined;

/** Card state: counted, claimed but still missing something, or open. */
const criterionState = (
  result: GatedCriterionResult | undefined,
): "met" | "progress" | "open" => {
  if (result?.met) return "met";
  if (result?.statusPasses) return "progress";
  return "open";
};

interface CriterionCardProps {
  criterion: EvidenceCriterion;
  progress: EvidenceCriterionProgress;
  /** The engine's view of this criterion's gate. */
  result?: GatedCriterionResult;
  policy: CriterionPolicy;
  passingStatuses: string[];
  /** Whether the methodology asks for evidence at this criterion's level. */
  evidenceRequired: boolean;
  /** What still keeps this criterion from counting, each item named. */
  openItems: OpenItem[];
  evidenceFiles: AssessmentEvidenceFile[];
  onUpdate: (update: Partial<EvidenceCriterionProgress>) => void;
  onAddEvidence: (files: FileList) => Promise<void>;
  /** Attaches a file already stored in this assessment. */
  onPickEvidence: (id: string) => void;
  onRemoveEvidence: (id: string) => void;
  /** The assessment questions linked to this criterion, already rendered. */
  children?: React.ReactNode;
}

const StateChip: React.FC<{
  result?: GatedCriterionResult;
  status: string;
  statusLabel?: string;
  passingLabel: string;
}> = ({ result, status, statusLabel, passingLabel }) => {
  if (status === "not-assessed" || !statusLabel) return null;
  if (result?.met) {
    return (
      <span className="evidence-criterion__chip evidence-criterion__chip--ok">
        {passingLabel}
      </span>
    );
  }
  if (result?.statusPasses) {
    return (
      <span className="evidence-criterion__chip evidence-criterion__chip--warn">
        {passingLabel}, not yet supported
      </span>
    );
  }
  return <span className="evidence-criterion__chip">{statusLabel}</span>;
};

const CriterionEvidence: React.FC<
  Pick<
    CriterionCardProps,
    | "policy"
    | "progress"
    | "evidenceFiles"
    | "onUpdate"
    | "onAddEvidence"
    | "onPickEvidence"
    | "onRemoveEvidence"
  > & { criterionId: string }
> = ({
  criterionId,
  policy,
  progress,
  evidenceFiles,
  onUpdate,
  onAddEvidence,
  onPickEvidence,
  onRemoveEvidence,
}) => (
  <div className="evidence-criterion__evidence">
    <TextArea
      label={policy?.evidence.statementLabel ?? "Evidence"}
      labelNote="or attach a file"
      hint={policy?.evidence.statementHint}
      rows={3}
      value={progress.evidenceStatement}
      onChange={(event) => onUpdate({ evidenceStatement: event.target.value })}
    />
    <EvidenceAttachments
      ownerLabel={`criterion ${criterionId}`}
      evidenceIds={progress.evidenceIds}
      evidenceFiles={evidenceFiles}
      onAdd={onAddEvidence}
      onPick={onPickEvidence}
      onRemove={onRemoveEvidence}
      acceptedMediaTypes={policy?.evidence.acceptedMediaTypes}
    />
  </div>
);

export const CriterionCard: React.FC<CriterionCardProps> = ({
  criterion,
  progress,
  result,
  policy,
  passingStatuses,
  evidenceRequired,
  openItems,
  evidenceFiles,
  onUpdate,
  onAddEvidence,
  onPickEvidence,
  onRemoveEvidence,
  children,
}) => {
  const statuses = policy?.statuses ?? [];
  const passingLabel =
    statuses.find((option) => passingStatuses.includes(option.value))?.label ??
    "Met";
  const statusLabel = statuses.find(
    (option) => option.value === progress.status,
  )?.label;
  const headingId = `criterion-${criterion.id}`;
  // Named only once the assessor has concluded; before that the level's
  // open-items list carries them.
  const blockers = passingStatuses.includes(progress.status) ? openItems : [];

  return (
    <article
      aria-labelledby={headingId}
      className={`evidence-criterion evidence-criterion--${criterionState(result)}`}
    >
      <header className="evidence-criterion__header">
        <span
          className="evidence-criterion__number"
          title={`Criterion ${criterion.id}`}
        >
          {criterionLabel(criterion.id)}
        </span>
        <div className="evidence-criterion__statement" id={headingId}>
          <span className="pkimm-visually-hidden">
            Criterion {criterion.id}:{" "}
          </span>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {criterion.text}
          </ReactMarkdown>
        </div>
        <StateChip
          result={result}
          status={progress.status}
          statusLabel={statusLabel}
          passingLabel={passingLabel}
        />
      </header>

      {/* Questions and evidence first; the conclusion is the last action. */}
      <section
        className="evidence-criterion__support"
        aria-label={`Support for criterion ${criterion.id}`}
      >
        {children ? (
          <ol className="evidence-criterion__questions">{children}</ol>
        ) : null}
        {evidenceRequired ? (
          <CriterionEvidence
            criterionId={criterion.id}
            policy={policy}
            progress={progress}
            evidenceFiles={evidenceFiles}
            onUpdate={onUpdate}
            onAddEvidence={onAddEvidence}
            onPickEvidence={onPickEvidence}
            onRemoveEvidence={onRemoveEvidence}
          />
        ) : null}
        <TextArea
          label="Notes and gaps"
          labelNote="optional"
          rows={2}
          value={progress.notes}
          onChange={(event) => onUpdate({ notes: event.target.value })}
        />
      </section>

      <div className="evidence-criterion__decision">
        <ChoiceGroup
          legend="Your conclusion"
          name={`status-${criterion.id}`}
          options={statuses}
          value={progress.status}
          onChange={(status) => onUpdate({ status })}
          passingValues={passingStatuses}
        />
        {blockers.length > 0 ? (
          <div className="evidence-question__issues" aria-live="polite">
            <p>This does not count as {passingLabel} yet. Still open:</p>
            <ul>
              {blockers.map((item) => (
                <li key={`${item.kind}-${item.label}`}>{item.label}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </article>
  );
};

/** Stands in for a question whose form is shown under an earlier criterion. */
export const QuestionReference: React.FC<{
  questionId: string;
  criterionId: string;
  /** Scrolls to the question and focuses it, without touching the URL. */
  onOpen: () => void;
}> = ({ questionId, criterionId, onOpen }) => (
  <li className="evidence-question">
    Question {questionId} is answered under criterion {criterionId}.{" "}
    <a
      href={`#question-${questionId}`}
      onClick={(event) => {
        // The widget lives in a host page; its URL fragment is not ours.
        event.preventDefault();
        onOpen();
      }}
    >
      Go to question {questionId}
    </a>
  </li>
);

interface QuestionCardProps {
  question: EvidenceQuestion;
  kind: EvidenceQuestionGroup["kind"];
  profile: AssessmentProfileData;
  /** Saved progress, or undefined when the question is untouched. */
  progress: EvidenceQuestionProgress | undefined;
  evidenceFiles: AssessmentEvidenceFile[];
  onUpdate: (update: Partial<EvidenceQuestionProgress>) => void;
  onAddEvidence: (
    limits: { acceptedMediaTypes?: string[]; maxFiles?: number },
    files: FileList,
  ) => Promise<void>;
  /** Attaches a file already stored in this assessment. */
  onPickEvidence: (
    limits: { acceptedMediaTypes?: string[]; maxFiles?: number },
    id: string,
  ) => void;
  onRemoveEvidence: (id: string) => void;
  /**
   * "step": a numbered item inside its criterion's support section (an
   * <li>). "panel": just the form, for a side panel that shows the question
   * itself. "card": a card of its own.
   */
  layout?: "card" | "step" | "panel";
}

const QuestionStatus: React.FC<{
  complete: boolean;
  started: boolean;
  unsupported: boolean;
}> = ({ complete, started, unsupported }) => {
  if (complete && unsupported) {
    return <span className="evidence-question__status">Does not support</span>;
  }
  if (complete) {
    return (
      <span className="evidence-question__status evidence-question__status--ok">
        Answered
      </span>
    );
  }
  return (
    <span className="evidence-question__status">
      {started ? "In progress" : "To answer"}
    </span>
  );
};

export const QuestionCard: React.FC<QuestionCardProps> = ({
  question,
  kind,
  profile,
  progress: savedProgress,
  evidenceFiles,
  onUpdate,
  onAddEvidence,
  onPickEvidence,
  onRemoveEvidence,
  layout = "card",
}) => {
  const progress = savedProgress ?? emptyQuestionProgress();
  const definition = responseDefinition(question, kind, profile);
  const issues = questionResponseIssues(
    question,
    kind,
    profile,
    progress,
    evidenceFiles,
  );
  const started = Boolean(savedProgress);
  const defaults = profile.runtime.questions?.defaults[kind];
  const acceptsEvidence = Boolean(definition.evidence) || kind === "assessment";
  const headingId = `question-${question.id}`;
  const guidance = splitGuidance(question.guidance ?? "");
  // Only a question linked to a criterion (a step) can hold one back, and
  // only when findings are derived from the answers.
  const unsupported =
    layout === "step" && !questionFindingsExplicit(profile)
      ? nonSupportingAnswers(question, savedProgress)
      : [];
  const evidenceLimits = {
    acceptedMediaTypes: definition.evidence?.acceptedMediaTypes,
    maxFiles: definition.evidence?.maxFiles,
  };

  const body = (
    <>
      {guidance.lead ? (
        <div className="evidence-question__guidance">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {guidance.lead}
          </ReactMarkdown>
          {guidance.rest ? (
            <details>
              <summary>More guidance for question {question.id}</summary>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {guidance.rest}
              </ReactMarkdown>
            </details>
          ) : null}
        </div>
      ) : null}
      {/* A profile-defined response form already shows what is expected. */}
      {question.expectedInput && !question.response ? (
        <p className="evidence-question__guidance">
          Expected: {question.expectedInput}
        </p>
      ) : null}
      <QuestionResponseFields
        question={question}
        kind={kind}
        profile={profile}
        progress={progress}
        onChange={onUpdate}
      />
      {acceptsEvidence ? (
        <EvidenceAttachments
          ownerLabel={`question ${question.id}`}
          evidenceIds={progress.evidenceIds}
          evidenceFiles={evidenceFiles}
          onAdd={(files) => onAddEvidence(evidenceLimits, files)}
          onPick={(id) => onPickEvidence(evidenceLimits, id)}
          onRemove={onRemoveEvidence}
          label={definition.evidence?.label ?? defaults?.evidenceLabel}
          description={
            definition.evidence?.description ?? defaults?.evidenceDescription
          }
          acceptedMediaTypes={definition.evidence?.acceptedMediaTypes}
          maxFiles={definition.evidence?.maxFiles}
        />
      ) : null}
      {started && issues.length > 0 ? (
        <div className="evidence-question__issues">
          <p>Still needed for this answer:</p>
          <ul>
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {unsupported.length > 0 ? (
        <div className="evidence-question__issues">
          <p>This answer does not support the criterion:</p>
          <ul>
            {unsupported.map((entry) => (
              <li key={entry.fieldKey}>
                {entry.label}: {entry.answer}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );

  const header = (
    <header className="evidence-question__header">
      <div className="evidence-question__text" id={headingId}>
        <span className="evidence-question__id">{question.id}</span>
        <ReactMarkdown remarkPlugins={[remarkGfm]}>
          {question.question}
        </ReactMarkdown>
      </div>
      <QuestionStatus
        complete={issues.length === 0}
        started={started}
        unsupported={unsupported.length > 0}
      />
    </header>
  );

  if (layout === "panel") {
    return <div className="evidence-question">{body}</div>;
  }

  if (layout === "step") {
    return (
      <li className="evidence-question" aria-labelledby={headingId}>
        {header}
        {body}
      </li>
    );
  }

  return (
    <Card
      as="article"
      padding="lg"
      className="evidence-question evidence-question--card"
      aria-labelledby={headingId}
    >
      {header}
      {body}
    </Card>
  );
};

interface LevelNavigationProps {
  previous?: number;
  next?: number;
  onSelect: (level: number) => void;
}

/** Back and Continue buttons at the end of a level. */
export const LevelNavigation: React.FC<LevelNavigationProps> = ({
  previous,
  next,
  onSelect,
}) => {
  if (previous === undefined && next === undefined) return null;
  return (
    <nav
      className="evidence-assessment-level-nav"
      aria-label="Move between levels"
    >
      {previous === undefined ? (
        <span />
      ) : (
        <Button onClick={() => onSelect(previous)}>
          Back to Level {previous}
        </Button>
      )}
      {next === undefined ? null : (
        <Button variant="primary" onClick={() => onSelect(next)}>
          Continue to Level {next}
        </Button>
      )}
    </nav>
  );
};
