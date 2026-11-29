import React, { useEffect, useRef, useState } from "react";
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
  const rootRef = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState("");
  // The stored file just attached from the picker: once it is listed, focus
  // moves to its Remove button, which exists even when the picker is gone.
  const [picked, setPicked] = useState<string | null>(null);
  const pickedListed = picked !== null && evidenceIds.includes(picked);
  useEffect(() => {
    if (!pickedListed) return;
    rootRef.current
      ?.querySelector<HTMLElement>(`[data-evidence-id="${picked}"] button`)
      ?.focus();
    setPicked(null);
  }, [picked, pickedListed]);
  const files = evidenceIds
    .map((id) => evidenceFiles.find((file) => file.id === id))
    .filter((file): file is AssessmentEvidenceFile => Boolean(file));
  const full = maxFiles !== undefined && files.length >= maxFiles;
  const reusable =
    onPick && !disabled && !full
      ? reusableEvidenceFiles(evidenceFiles, evidenceIds, acceptedMediaTypes)
      : [];

  return (
    <div className="evidence-assessment-evidence-attachments" ref={rootRef}>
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
        <div className="evidence-assessment-evidence-attachments__header">
          <Select
            label={`Use a file already attached: ${label} for ${ownerLabel}`}
            hideLabel
            value={reusable.some((file) => file.id === chosen) ? chosen : ""}
            onChange={(event) => setChosen(event.target.value)}
          >
            <option value="">Use a file already attached</option>
            {reusable.map((file) => (
              <option key={file.id} value={file.id}>
                {file.name} ({formatBytes(file.size)})
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            variant="secondary"
            disabled={!reusable.some((file) => file.id === chosen)}
            aria-label={`Attach the chosen file: ${label} for ${ownerLabel}`}
            onClick={() => {
              setPicked(chosen);
              setChosen("");
              onPick?.(chosen);
            }}
          >
            Attach
          </Button>
        </div>
      ) : null}
      {description ? (
        <p className="evidence-assessment-evidence-attachments__description">
          {description}
        </p>
      ) : null}
      {files.length === 0 ? null : (
        <ul className="evidence-assessment-evidence-attachments__list">
          {files.map((file) => (
            <li key={file.id} data-evidence-id={file.id}>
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
