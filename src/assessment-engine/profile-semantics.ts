import type { AssessmentProfileData, AssessmentSubjectField } from "./types";
import {
  MAX_EVIDENCE_FILE_BYTES,
  MAX_EVIDENCE_PACKAGE_BYTES,
} from "./evidence";

const assertUnique = (values: string[], message: string): void => {
  if (new Set(values).size !== values.length) throw new Error(message);
};

const validateDefaultSource = (
  field: AssessmentSubjectField,
  knownFields: Set<string>,
): void => {
  if (!field.defaultFrom) return;
  if (!knownFields.has(field.defaultFrom)) {
    throw new Error(
      `Subject field ${field.key} defaults from unknown field: ${field.defaultFrom}`,
    );
  }
  if (field.defaultFrom === field.key) {
    throw new Error(`Subject field ${field.key} cannot default from itself.`);
  }
};

const validateSubjectSuggestion = (
  field: AssessmentSubjectField,
  knownFields: Set<string>,
): void => {
  if (!field.suggestion) return;
  if (field.format !== "cpe-2.3") {
    throw new Error(
      `Subject field ${field.key} uses a CPE suggestion without the cpe-2.3 format.`,
    );
  }
  const sourceFields = [
    field.suggestion.vendorField,
    field.suggestion.productField,
    field.suggestion.versionField,
  ];
  const unknownField = sourceFields.find((source) => !knownFields.has(source));
  if (unknownField) {
    throw new Error(
      `Subject field ${field.key} suggestion references unknown field: ${unknownField}`,
    );
  }
};

const validateSubjectPolicy = (profile: AssessmentProfileData): void => {
  const fields = profile.runtime.subjectFields;
  const fieldKeys = fields.map(({ key }) => key);
  assertUnique(fieldKeys, "Assessment subject field keys must be unique.");
  const knownFields = new Set(fieldKeys);
  for (const field of fields) {
    validateDefaultSource(field, knownFields);
    validateSubjectSuggestion(field, knownFields);
  }
  for (const rule of profile.runtime.subjectRules ?? []) {
    for (const field of rule.fields) {
      if (!knownFields.has(field)) {
        throw new Error(`Subject rule references unknown field: ${field}`);
      }
    }
  }

  const groups = profile.runtime.subjectGroups ?? [];
  assertUnique(
    groups.map(({ id }) => id),
    "Subject group ids must be unique.",
  );
  const groupedFields = groups.flatMap((group) => group.fields);
  assertUnique(groupedFields, "A subject field may belong to one group only.");
  for (const field of groupedFields) {
    if (!knownFields.has(field)) {
      throw new Error(`Subject group references unknown field: ${field}`);
    }
  }

  for (const format of ["cpe-2.3", "package-url"] as const) {
    if (fields.filter((field) => field.format === format).length > 1) {
      throw new Error(`Only one ${format} subject field may be configured.`);
    }
  }
};

const validateAssurancePolicy = (profile: AssessmentProfileData): void => {
  const profiles = profile.assurance.profiles;
  assertUnique(
    profiles.map(({ id }) => id),
    "Assurance profile ids must be unique.",
  );
  const defaultAssurance = profiles.find(
    ({ id }) => id === profile.assurance.defaultProfile,
  );
  if (!defaultAssurance) {
    throw new Error("Default assurance profile is not declared.");
  }
  if (defaultAssurance.availability !== "browser") {
    throw new Error(
      "Default assurance profile must be available in the browser.",
    );
  }

  const browserProfiles = profiles.filter(
    ({ availability }) => availability === "browser",
  );
  for (const assurance of browserProfiles) {
    const claimsCertification =
      assurance.independentVerification ||
      assurance.certification ||
      assurance.requiredFacets.includes("certification-issuance");
    if (claimsCertification) {
      throw new Error(
        "Browser assurance profiles cannot claim independent verification or certification.",
      );
    }
  }
};

const validateWeightedExperience = (profile: AssessmentProfileData): void => {
  // Keyed on the strategy as well as the experience: the strategy is what
  // selects the component that mounts, so every profile that can mount the
  // weighted assessment passes these checks.
  const experience = profile.runtime.experience === "weighted-maturity";
  const strategy = profile.runtime.methodology.strategy === "weighted-average";
  if (!experience && !strategy) return;
  if (!strategy) {
    throw new Error(
      "The weighted-maturity experience requires the weighted-average strategy.",
    );
  }
  if (!experience) {
    throw new Error(
      "The weighted-average strategy requires the weighted-maturity experience.",
    );
  }
  const parameters = profile.runtime.methodology.parameters;
  const supported =
    parameters.minimumLevel === 0 &&
    parameters.maximumLevel === 5 &&
    ["floor", "round", "ceil"].includes(String(parameters.rounding)) &&
    parameters.categoryWeightField === "weight" &&
    parameters.requirementWeightField === "weight" &&
    parameters.excludeNotApplicable === true;
  if (!supported) {
    throw new Error(
      "Weighted maturity parameters must use levels 0-5, supported rounding, weight fields, and Not Applicable exclusion.",
    );
  }
};

const validateEvidencePolicy = (profile: AssessmentProfileData): void => {
  const criterion = profile.runtime.criterion;
  if (!criterion) {
    throw new Error(
      "The evidence-gated-maturity experience requires a criterion policy.",
    );
  }
  const evidence = criterion.evidence;
  const statusValues = criterion.statuses.map(({ value }) => value);
  assertUnique(statusValues, "Criterion status values must be unique.");
  for (const status of evidence.requiredForStatuses) {
    if (!statusValues.includes(status)) {
      throw new Error(
        `Evidence policy references unknown criterion status: ${status}`,
      );
    }
  }
  if (evidence.maxFileBytes > evidence.maxPackageBytes) {
    throw new Error("Evidence maxFileBytes cannot exceed maxPackageBytes.");
  }
  if (
    evidence.maxFileBytes > MAX_EVIDENCE_FILE_BYTES ||
    evidence.maxPackageBytes > MAX_EVIDENCE_PACKAGE_BYTES
  ) {
    throw new Error("Evidence limits exceed the browser safety maximum.");
  }
  if (evidence.acceptedMediaTypes.length === 0) {
    throw new Error("At least one evidence media type must be accepted.");
  }
  const requiredValidators = [
    "sha256-integrity",
    "reference-presence",
  ] as const;
  const validatorsMatch =
    evidence.validators.length === requiredValidators.length &&
    requiredValidators.every((validator) =>
      evidence.validators.includes(validator),
    );
  if (!validatorsMatch) {
    throw new Error(
      "Evidence validators must be sha256-integrity and reference-presence.",
    );
  }
};

const validateGatedExperience = (profile: AssessmentProfileData): void => {
  // Keyed on the strategy as well as the experience, as above.
  const experience = profile.runtime.experience === "evidence-gated-maturity";
  const strategy = profile.runtime.methodology.strategy === "cumulative-gates";
  if (!experience && !strategy) return;
  if (!strategy) {
    throw new Error(
      "The evidence-gated-maturity experience requires the cumulative-gates strategy.",
    );
  }
  if (!experience) {
    throw new Error(
      "The cumulative-gates strategy requires the evidence-gated-maturity experience.",
    );
  }
  const criterion = profile.runtime.criterion;
  if (!criterion) {
    throw new Error(
      "The evidence-gated-maturity experience requires a criterion policy.",
    );
  }
  const parameters = profile.runtime.methodology.parameters;
  const passingStatuses = parameters.passingStatuses;
  const defaultBaselineStatus = parameters.defaultBaselineStatus;
  const passingQuestionFindings = parameters.passingQuestionFindings;
  const questionFindingValues =
    profile.runtime.questions?.findings.map(({ value }) => value) ?? [];
  const findingMode = parameters.questionFindingMode;
  if (
    findingMode !== undefined &&
    findingMode !== "explicit" &&
    findingMode !== "derived"
  ) {
    throw new Error(
      'questionFindingMode must be "explicit" or "derived" when set.',
    );
  }
  const questionParametersMatch =
    profile.schemaVersion === "1.0.0" ||
    findingMode === "derived" ||
    (Array.isArray(passingQuestionFindings) &&
      passingQuestionFindings.length > 0 &&
      passingQuestionFindings.every(
        (finding) =>
          typeof finding === "string" &&
          questionFindingValues.includes(finding),
      ));
  const parametersMatch =
    parameters.baselineLevel === 0 &&
    parameters.minimumLevel === 0 &&
    parameters.maximumLevel === 5 &&
    parameters.evidenceRequiredFromLevel ===
      criterion.evidence.requiredFromLevel &&
    Array.isArray(passingStatuses) &&
    passingStatuses.length === criterion.evidence.requiredForStatuses.length &&
    passingStatuses.every(
      (status) =>
        typeof status === "string" &&
        criterion.evidence.requiredForStatuses.includes(status),
    ) &&
    (defaultBaselineStatus === undefined ||
      (typeof defaultBaselineStatus === "string" &&
        passingStatuses.includes(defaultBaselineStatus))) &&
    questionParametersMatch;
  if (!parametersMatch) {
    throw new Error(
      "Cumulative gate parameters must match the declared criterion, question, evidence, and level policies.",
    );
  }
  const statusValues = new Set(criterion.statuses.map(({ value }) => value));
  for (const status of criterion.questionsForStatuses ?? []) {
    if (!statusValues.has(status)) {
      throw new Error(
        `questionsForStatuses references unknown criterion status: ${status}`,
      );
    }
  }
  validateEvidencePolicy(profile);
};

const validateReportPolicy = (profile: AssessmentProfileData): void => {
  if (profile.report.includeAttestation && !profile.report.signing) {
    throw new Error("Attestation reports require a signing policy.");
  }
  const fieldNames =
    profile.report.signing?.fields.map(({ name }) => name) ?? [];
  assertUnique(fieldNames, "PDF signature field names must be unique.");
};

export const validateAssessmentProfileSemantics = (
  profile: AssessmentProfileData,
): void => {
  validateSubjectPolicy(profile);
  if (profile.runtime.questions) {
    assertUnique(
      profile.runtime.questions.findings.map(({ value }) => value),
      "Question finding values must be unique.",
    );
  }
  validateAssurancePolicy(profile);
  validateWeightedExperience(profile);
  validateGatedExperience(profile);
  validateReportPolicy(profile);
};
