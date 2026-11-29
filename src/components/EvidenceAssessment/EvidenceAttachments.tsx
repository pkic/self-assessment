import React, { useRef } from "react";
import type { AssessmentEvidenceFile } from "./types";
import { Button, Select } from "../ui";
import { reusableEvidenceFiles } from "./walkthrough";

interface Props {
  ownerLabel: string;
  evidenceIds: string[];
  evidenceFiles: AssessmentEvidenceFile[];
  onAdd: (files: FileList) => Promise<void>;
  /** Attaches a file already stored in this assessment, by id. */
  onPick?: (evidenceId: string) => void;
  onRemove: (evidenceId: string) => void;
  disabled?: boolean;
  label?: string;
  description?: string;
  acceptedMediaTypes?: string[];
  maxFiles?: number;
}

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const EvidenceAttachments: React.FC<Props> = ({
  ownerLabel,
  evidenceIds,
  evidenceFiles,
  onAdd,
  onPick,
  onRemove,
  disabled = false,
  label = "Evidence files",
  description,
  acceptedMediaTypes = ["*/*"],
  maxFiles,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const files = evidenceIds
    .map((id) => evidenceFiles.find((file) => file.id === id))
    .filter((file): file is AssessmentEvidenceFile => Boolean(file));
  const full = maxFiles !== undefined && files.length >= maxFiles;
  const reusable =
    onPick && !disabled && !full
      ? reusableEvidenceFiles(evidenceFiles, evidenceIds, acceptedMediaTypes)
      : [];

  return (
    <div className="evidence-assessment-evidence-attachments">
      <div className="evidence-assessment-evidence-attachments__header">
        <span>
          {label}
          {files.length > 0 ? (
            <span className="evidence-assessment-evidence-attachments__count">
              {" "}
              ({files.length})
            </span>
          ) : null}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={disabled || full}
          aria-label={`Attach files: ${label}`}
          onClick={() => inputRef.current?.click()}
        >
          Attach files
        </Button>
        <input
          ref={inputRef}
          className="pkimm-visually-hidden"
          type="file"
          multiple={maxFiles !== 1}
          accept={acceptedMediaTypes.join(",")}
          aria-label={`Add ${label} for ${ownerLabel}`}
          onChange={async (event) => {
            if (event.target.files?.length) await onAdd(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      {reusable.length > 0 ? (
        <Select
          label={`Use a file already attached: ${label} for ${ownerLabel}`}
          hideLabel
          value=""
          onChange={(event) => {
            if (event.target.value) onPick?.(event.target.value);
          }}
        >
          <option value="">Use a file already attached</option>
          {reusable.map((file) => (
            <option key={file.id} value={file.id}>
              {file.name} ({formatBytes(file.size)})
            </option>
          ))}
        </Select>
      ) : null}
      {description ? (
        <p className="evidence-assessment-evidence-attachments__description">
          {description}
        </p>
      ) : null}
      {files.length === 0 ? null : (
        <ul className="evidence-assessment-evidence-attachments__list">
          {files.map((file) => (
            <li key={file.id}>
              <span>
                <strong>{file.name}</strong> ({formatBytes(file.size)})
                <small>SHA-256 {file.sha256.slice(0, 16)}…</small>
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onRemove(file.id)}
                aria-label={`Remove ${file.name} from ${ownerLabel}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
