import React, { useEffect, useMemo, useRef, useState } from "react";
import { Banner, Button, Card } from "../ui";
import { evidenceCriterionPolicy } from "../../assessment-engine/profile";
import { shellCapabilities } from "../../assessment-engine/capabilities";
import { newAssessmentId } from "../../assessment-engine/id";
import {
  evidenceMediaTypeAllowed,
  secureCryptographyAvailable,
} from "../../assessment-engine/evidence";
import { assessmentSubjectIssues } from "../../assessment-engine/subject-validation";
import {
  deleteEvidenceAssessment,
  listEvidenceAssessments,
  saveEvidenceAssessment,
  selectEvidenceAssessment,
} from "./storage";
import {
  downloadAssessmentPackage,
  evidenceFromFiles,
  maxAssessmentPackageFileBytes,
  newEvidenceAssessment,
  parseAssessmentPackage,
} from "./machine";
import { downloadEvidenceAssessmentPdf } from "./pdf";
import {
  calculateGatedMaturityScore,
  emptyCriterionProgress,
} from "../../assessment-engine/methodologies/cumulativeGates";
import type {
  EvidenceAssessmentRecord,
  EvidenceCriterionProgress,
  EvidenceModelData,
  EvidenceQuestionProgress,
} from "./types";
import { buildMaturityGateVisualization } from "../../assessment-engine/visualizations/maturityGates";
import { ApprovalPolicyCard } from "./ApprovalPolicyCard";
import { MaturityProgressPanel } from "./MaturityProgressPanel";
import { openItemControl } from "./OpenItems";
import { attachEvidenceFiles, type OpenItem } from "./walkthrough";
import {
  baselineReport,
  openItemsForLevel,
  withBaselineState,
  withReportedBaseline,
} from "./baseline";
import { loadActiveAssessment, loadEvidenceModel } from "./loadAssessment";
import {
  errorMessage,
  exportBlockedReason,
  questionFindingsExplicit,
  scopeSummary,
} from "./assessmentView";
import { ScopeForm } from "./ScopeForm";
import { GatedLevelTab, type EvidenceOwner } from "./GatedLevelTab";
import { updateSubjectWithDefaults } from "../../assessment-engine/subject-convenience";
import { emptyQuestionProgress } from "./questionResponse";
import {
  PrivacyChip,
  ShellBody,
  ShellFrame,
  ShellHeader,
  ShellPanel,
  ShellRail,
} from "../Assessment/AssessmentShell";
import type { SectionTab } from "../Assessment/contentTabs";
import type { AssessmentViewProps } from "../Assessment/methodologyViews";
import { SaveStatusChip } from "../SaveStatusChip/SaveStatusChip";
import { deriveSaveStatus } from "../../utils/saveStatus";
import "./EvidenceAssessment.module.scss";
import "./GatedAssessment.module.scss";

type Props = Pick<AssessmentViewProps, "src" | "profile">;

const SUBJECT_TAB = "subject";
const levelTab = (level: number): string => `level-${level}`;
const tabLevel = (tab: string): number | null =>
  tab.startsWith("level-") ? Number(tab.slice("level-".length)) : null;

export const EvidenceAssessment: React.FC<Props> = ({ src, profile }) => {
  const cryptographyAvailable = secureCryptographyAvailable();
  const [model, setModel] = useState<EvidenceModelData | null>(null);
  // The record as stored. What the screen, the score, the package and the
  // PDF use is `record` below, where the reported baseline is applied;
  // storage is only written with it after an edit.
  const [stored, setRecord] = useState<EvidenceAssessmentRecord | null>(null);
  const [assessments, setAssessments] = useState<EvidenceAssessmentRecord[]>(
    [],
  );
  const [currentTab, setCurrentTab] = useState<string>(SUBJECT_TAB);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusPanelOnNextTabChange = useRef(false);
  const importRef = useRef<HTMLInputElement>(null);
  const capabilities = shellCapabilities(profile.runtime.methodology);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const load = async () => {
      try {
        const parsed = await loadEvidenceModel(src, profile, controller.signal);
        if (cancelled) return;
        setModel(parsed);
        const { current, assessments: stored } = await loadActiveAssessment(
          parsed,
          profile,
        );
        if (cancelled) return;
        setRecord(current);
        setAssessments(stored);
      } catch (error_) {
        if (!cancelled) setError(errorMessage(error_));
      }
    };
    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [profile, src]);

  useEffect(() => {
    if (!stored) return;
    const record = stored;
    setSaving(true);
    const timeout = window.setTimeout(() => {
      void saveEvidenceAssessment(record).then(async () => {
        setAssessments(
          (await listEvidenceAssessments()).filter(
            (item) => item.dataVersion === record.dataVersion,
          ),
        );
        setSaving(false);
        setLastSavedAt(new Date().toISOString());
      });
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [stored]);

  const record = useMemo(
    () =>
      model && stored ? withReportedBaseline(model, profile, stored) : stored,
    [model, profile, stored],
  );

  // After a tab switch the panel takes focus, so a screen reader announces
  // the new content, as in every assessment the shell hosts.
  useEffect(() => {
    if (!focusPanelOnNextTabChange.current) return;
    focusPanelOnNextTabChange.current = false;
    panelRef.current?.focus();
  }, [currentTab]);

  const score = useMemo(
    () =>
      model && record
        ? calculateGatedMaturityScore(
            model,
            record,
            profile.runtime.methodology,
          )
        : null,
    [model, profile, record],
  );
  const criterionPolicy = evidenceCriterionPolicy(profile);
  const selectedLevel = tabLevel(currentTab);
  const level = model?.levels.find((item) => item.number === selectedLevel);

  const selectTab = (tab: string) => {
    focusPanelOnNextTabChange.current = true;
    setCurrentTab(tab);
  };

  // Shows the tab an open item belongs to, then moves to its control.
  const goToOpenItem = (item: OpenItem) => {
    const onSubject = item.kind === "field" && !item.questionId;
    setCurrentTab(onSubject ? SUBJECT_TAB : levelTab(item.level));
    const fieldLabel = model?.levels
      .flatMap((entry) => entry.assessment.groups)
      .flatMap((group) => group.questions)
      .find((question) => question.id === item.questionId)
      ?.response?.fields.find((field) => field.key === item.fieldKey)?.label;
    window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const subjectLabel = profile.runtime.subjectFields.find(
        (field) => field.key === item.fieldKey,
      )?.label;
      const control = onSubject
        ? (Array.from(panel.querySelectorAll("label"))
            .find(
              (label) =>
                subjectLabel !== undefined &&
                label.textContent?.trim().startsWith(subjectLabel),
            )
            ?.querySelector<HTMLElement>("input, select, textarea") ??
          panel.querySelector<HTMLElement>("input, select, textarea"))
        : openItemControl(panel, item, fieldLabel);
      control?.scrollIntoView?.({ block: "center" });
      (control ?? panel).focus();
    });
  };

  const mutate = (
    updater: (current: EvidenceAssessmentRecord) => EvidenceAssessmentRecord,
  ) =>
    setRecord((current) =>
      current && model
        ? withReportedBaseline(model, profile, {
            ...updater(current),
            updatedAt: new Date().toISOString(),
          })
        : current,
    );

  // A record from storage or a file is shown, and left stored, as it is.
  const show = (next: EvidenceAssessmentRecord) => {
    setRecord(next);
    setCurrentTab(SUBJECT_TAB);
  };

  const updateSubjectField = (field: string, value: string) =>
    mutate((current) => ({
      ...current,
      subject: updateSubjectWithDefaults(
        profile,
        current.subject,
        field,
        value,
      ),
    }));

  const updateCriterion = (
    id: string,
    update: Partial<EvidenceCriterionProgress>,
  ) =>
    mutate((current) => ({
      ...current,
      criterionProgress: {
        ...current.criterionProgress,
        [id]: {
          ...(current.criterionProgress[id] ?? emptyCriterionProgress()),
          ...update,
        },
      },
    }));

  const updateQuestion = (
    id: string,
    update: Partial<EvidenceQuestionProgress>,
  ) =>
    mutate((current) => {
      const progress = current.questionProgress[id] ?? emptyQuestionProgress();
      return {
        ...current,
        questionProgress: {
          ...current.questionProgress,
          [id]: {
            ...progress,
            ...update,
            values: update.values
              ? { ...progress.values, ...update.values }
              : progress.values,
          },
        },
      };
    });

  const assertRoomFor = (owner: EvidenceOwner, count: number) => {
    const existingOwnerCount =
      owner.kind === "question"
        ? (record?.questionProgress[owner.id]?.evidenceIds.length ?? 0)
        : (record?.criterionProgress[owner.id]?.evidenceIds.length ?? 0);
    if (
      owner.maxFiles !== undefined &&
      existingOwnerCount + count > owner.maxFiles
    ) {
      throw new Error(
        `This evidence request accepts at most ${owner.maxFiles} file${owner.maxFiles === 1 ? "" : "s"}.`,
      );
    }
  };

  // Attaches a file that is already stored, under the checks an upload of
  // the same file would pass, and through the same record update.
  const pickEvidence = (owner: EvidenceOwner, evidenceId: string) => {
    const file = record?.evidenceFiles.find((item) => item.id === evidenceId);
    if (!file) return;
    try {
      assertRoomFor(owner, 1);
      const accepted =
        owner.acceptedMediaTypes ??
        criterionPolicy?.evidence.acceptedMediaTypes;
      if (!evidenceMediaTypeAllowed(file.mediaType, accepted)) {
        throw new Error(
          `Evidence media type is not accepted: ${file.mediaType}`,
        );
      }
      mutate((current) => attachEvidenceFiles(current, owner, [file]));
      setError(null);
    } catch (error_) {
      setError(errorMessage(error_));
    }
  };

  const addEvidence = async (owner: EvidenceOwner, files: FileList) => {
    if (!record) return;
    try {
      assertRoomFor(owner, files.length);
      const added = await evidenceFromFiles(
        Array.from(files),
        record.evidenceFiles,
        profile,
        owner.acceptedMediaTypes,
      );
      // The same file attached in several places is stored once: later
      // attachments point at the copy already in the assessment.
      mutate((current) => attachEvidenceFiles(current, owner, added));
      setError(null);
    } catch (error_) {
      setError(errorMessage(error_));
    }
  };

  const removeEvidence = (owner: EvidenceOwner, evidenceId: string) =>
    mutate((current) => {
      const criterionProgress = { ...current.criterionProgress };
      const questionProgress = { ...current.questionProgress };
      if (owner.kind === "criterion" && criterionProgress[owner.id]) {
        criterionProgress[owner.id] = {
          ...criterionProgress[owner.id],
          evidenceIds: criterionProgress[owner.id].evidenceIds.filter(
            (id) => id !== evidenceId,
          ),
        };
      }
      if (owner.kind === "question" && questionProgress[owner.id]) {
        questionProgress[owner.id] = {
          ...questionProgress[owner.id],
          evidenceIds: questionProgress[owner.id].evidenceIds.filter(
            (id) => id !== evidenceId,
          ),
        };
      }
      const stillReferenced = [
        ...Object.values(criterionProgress).flatMap((item) => item.evidenceIds),
        ...Object.values(questionProgress).flatMap((item) => item.evidenceIds),
      ].includes(evidenceId);
      return {
        ...current,
        criterionProgress,
        questionProgress,
        evidenceFiles: stillReferenced
          ? current.evidenceFiles
          : current.evidenceFiles.filter((file) => file.id !== evidenceId),
      };
    });

  const createAssessment = async () => {
    if (!model) return;
    const created = newEvidenceAssessment(model, profile);
    await saveEvidenceAssessment(created);
    show(created);
  };

  const selectAssessment = async (id: string) => {
    const selected = assessments.find((item) => item.id === id);
    if (!selected) return;
    await selectEvidenceAssessment(id);
    show(selected);
  };

  const deleteAssessment = async () => {
    if (!record || !model) return;
    if (!window.confirm(`Delete “${record.name}” from this browser?`)) return;
    await deleteEvidenceAssessment(record.id);
    const next =
      assessments.find((item) => item.id !== record.id) ??
      newEvidenceAssessment(model, profile);
    await saveEvidenceAssessment(next);
    show(next);
  };

  const importAssessment = async (file: File) => {
    if (!model) return;
    try {
      if (file.size > maxAssessmentPackageFileBytes(profile)) {
        throw new Error("The selected assessment package is too large.");
      }
      let imported = await parseAssessmentPackage(
        await file.text(),
        model,
        profile,
      );
      if (assessments.some((item) => item.id === imported.id)) {
        const now = new Date().toISOString();
        imported = {
          ...imported,
          id: newAssessmentId(),
          name: `${imported.name} (imported)`,
          createdAt: now,
          updatedAt: now,
        };
      }
      await saveEvidenceAssessment(imported);
      show(imported);
      setError(null);
    } catch (error_) {
      setError(errorMessage(error_));
    }
  };

  if (error && (!model || !record)) {
    return (
      <ShellFrame>
        <Banner tone="danger" title="The assessment could not be loaded">
          {error}
        </Banner>
      </ShellFrame>
    );
  }
  if (!model || !record || !score) {
    return (
      <ShellFrame>
        <output className="pkimm-gated-muted">Loading assessment…</output>
      </ShellFrame>
    );
  }

  const subjectIssues = assessmentSubjectIssues(profile, record.subject);
  const exportAvailable = cryptographyAvailable && subjectIssues.length === 0;
  const blockedReason = exportBlockedReason(
    cryptographyAvailable,
    subjectIssues,
  );
  const subject = scopeSummary(profile, record.subject);
  const report = baselineReport(model, profile, record);
  // One source for every level's state on screen: the score, with the
  // baseline step following what has been reported.
  const visualization = withBaselineState(
    buildMaturityGateVisualization(score, model.levels),
    report,
  );
  const claimed = visualization.find(
    (entry) => entry.level === score.achievedLevel,
  );
  // The tabs of this methodology: the subject, then one tab per level.
  const sections: SectionTab[] = [
    {
      id: SUBJECT_TAB,
      name: "Subject",
      ...(subject.complete
        ? { state: { kind: "established" as const, label: "complete" } }
        : {}),
    },
    ...visualization.map((entry): SectionTab => {
      const section = {
        id: levelTab(entry.level),
        name: `${entry.level} ${entry.name}`,
      };
      if (entry.status === "established") {
        return {
          ...section,
          state: { kind: "established", label: "established" },
        };
      }
      return entry.criteriaMet > 0 || entry.status === "complete"
        ? { ...section, state: { kind: "progress", label: "in progress" } }
        : section;
    }),
  ];
  const shellTabs = {
    modules: sections,
    currentTab,
    fullMode: true,
    capabilities,
  };
  // The one open-items list: what is open before the next level, headed by
  // the baseline inputs that are still missing, whatever level is next.
  const railTarget =
    score.nextLevel ?? (report && !report.established ? report.level : null);
  const railItems =
    railTarget === null
      ? []
      : openItemsForLevel(model, record, profile, railTarget);
  const findingOptions = questionFindingsExplicit(profile)
    ? (profile.runtime.questions?.findings.filter(
        ({ value }) => value !== "not-assessed",
      ) ?? [])
    : [];

  const exportJson = () => {
    if (!exportAvailable) {
      setError(blockedReason ?? "Export is not available yet.");
      return;
    }
    void downloadAssessmentPackage(model, profile, record).catch((error_) =>
      setError(errorMessage(error_)),
    );
  };
  const downloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      await downloadEvidenceAssessmentPdf(model, profile, record);
    } catch (error_) {
      setError(errorMessage(error_));
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <ShellFrame>
      <ShellHeader {...shellTabs} onSelect={selectTab}>
        <span
          className="pkimm-editing-chip"
          title={`${model.model.name} ${model.model.version}: ${record.name}`}
        >
          <span className="pkimm-editing-chip__caption">
            {model.model.abbreviation} {model.model.version}
          </span>
          <span className="pkimm-editing-chip__name">{record.name}</span>
        </span>
        <PrivacyChip />
        <SaveStatusChip
          status={deriveSaveStatus({
            backend: "indexeddb",
            isSaving: saving,
            lastSavedAt,
            saveError: null,
            exportNudge: "none",
          })}
          lastExportLabel={null}
          onExport={exportJson}
        />
      </ShellHeader>

      {error ? (
        <Banner tone="danger" onDismiss={() => setError(null)}>
          {error}
        </Banner>
      ) : null}
      {cryptographyAvailable ? null : (
        <Banner tone="info">
          This page is using an insecure HTTP connection. You can review and
          complete text fields, but evidence hashing, JSON export, and PDF
          generation require HTTPS or localhost.
        </Banner>
      )}

      <ShellBody>
        <ShellPanel ref={panelRef} ready {...shellTabs} onContinue={selectTab}>
          {currentTab === SUBJECT_TAB ? (
            <Card
              as="section"
              padding="lg"
              className="pkimm-gated-tab"
              aria-labelledby="pkimm-gated-subject-heading"
            >
              <h2 id="pkimm-gated-subject-heading">Subject</h2>
              <p className="pkimm-gated-muted">
                Identify the {model.model.subjectLabel.toLowerCase()} this
                assessment covers. {profile.profile.description}
              </p>
              <ScopeForm
                profile={profile}
                subject={record.subject}
                onChange={updateSubjectField}
              />
              <p aria-live="polite">
                <span
                  className={`pkimm-gated-state pkimm-gated-state--${
                    subject.complete ? "done" : "todo"
                  }`}
                >
                  {subject.complete ? "Complete" : "To do"}
                </span>{" "}
                {subject.summary}
              </p>
            </Card>
          ) : null}

          {level ? (
            <GatedLevelTab
              key={level.number}
              model={model}
              level={level}
              profile={profile}
              record={record}
              score={score}
              baseline={report?.level === level.number ? report : null}
              openItems={openItemsForLevel(
                model,
                record,
                profile,
                level.number,
              )}
              criterionPolicy={criterionPolicy}
              onUpdateCriterion={updateCriterion}
              onUpdateQuestion={updateQuestion}
              onAddEvidence={addEvidence}
              onPickEvidence={pickEvidence}
              onRemoveEvidence={removeEvidence}
              onOpenSubject={() => selectTab(SUBJECT_TAB)}
            />
          ) : null}

          {currentTab === "report" ? (
            <div className="pkimm-gated-tab">
              <Card
                as="section"
                padding="lg"
                aria-labelledby="pkimm-gated-report-heading"
              >
                <h2 id="pkimm-gated-report-heading">Report</h2>
                <p>
                  {claimed
                    ? `Level reached: Level ${claimed.level} · ${claimed.name}.`
                    : "No level is established yet."}{" "}
                  {report && !report.established
                    ? `Level ${report.level} is not reported yet. `
                    : ""}
                  {railItems.length > 0 && railTarget !== null
                    ? `${railItems.length} open before Level ${railTarget}.`
                    : ""}
                </p>
                {blockedReason ? (
                  <p className="pkimm-gated-muted">
                    The report and the package are available once this is
                    resolved: {blockedReason}
                  </p>
                ) : null}
                <div className="pkimm-gated-actions">
                  <Button
                    variant="primary"
                    disabled={generatingPdf || !exportAvailable}
                    onClick={() => void downloadPdf()}
                  >
                    {generatingPdf ? "Generating PDF…" : "Download PDF report"}
                  </Button>
                  <Button disabled={!exportAvailable} onClick={exportJson}>
                    Export JSON
                  </Button>
                </div>
              </Card>
              <ApprovalPolicyCard
                profile={profile}
                assuranceProfileId={record.assuranceProfileId}
              />
            </div>
          ) : null}

          {currentTab === "assessments" ? (
            <Card
              as="section"
              padding="lg"
              className="pkimm-gated-tab"
              aria-labelledby="pkimm-gated-assessments-heading"
            >
              <h2 id="pkimm-gated-assessments-heading">Assessments</h2>
              <ul className="pkimm-gated-saved">
                {assessments.map((item) => (
                  <li key={item.id}>
                    <span>
                      {item.name}
                      <small>
                        Updated {new Date(item.updatedAt).toLocaleDateString()}
                      </small>
                    </span>
                    <Button
                      size="sm"
                      disabled={item.id === record.id}
                      aria-label={
                        item.id === record.id
                          ? `${item.name} is open`
                          : `Open ${item.name}`
                      }
                      onClick={() => void selectAssessment(item.id)}
                    >
                      {item.id === record.id ? "Open now" : "Open"}
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="pkimm-gated-actions">
                <Button onClick={() => void createAssessment()}>
                  New assessment
                </Button>
                <Button onClick={() => importRef.current?.click()}>
                  Import JSON
                </Button>
                <Button
                  variant="danger"
                  onClick={() => void deleteAssessment()}
                >
                  Delete “{record.name}”
                </Button>
              </div>
              <input
                ref={importRef}
                className="pkimm-visually-hidden"
                type="file"
                accept="application/json,.json"
                aria-label={`Import ${model.model.abbreviation} assessment JSON`}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void importAssessment(file);
                  event.target.value = "";
                }}
              />
            </Card>
          ) : null}
        </ShellPanel>

        <ShellRail>
          <MaturityProgressPanel
            levels={model.levels}
            score={score}
            findings={findingOptions}
            scoringRule={model.scoring.rule}
            selectedLevel={selectedLevel}
            onSelectLevel={(number) => selectTab(levelTab(number))}
            visualization={visualization}
            openItems={railItems}
            onOpenItem={goToOpenItem}
          />
        </ShellRail>
      </ShellBody>
    </ShellFrame>
  );
};
