"use client";

import { FIXED_SEAT, resolveRelativeSeat } from "../../lib/seats";
import {
  useActionState,
  useCallback,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { NewTaskState } from "@/app/lib/actions";
import { createBodealerTask } from "@/app/lib/actions";
import {
  boardFileName,
  createBoardFile,
  parseBoardFile,
} from "@/app/lib/board-config-file";
import { prepareTask } from "@/app/lib/prepare-task";
import ConfigPreview from "./config-preview";
import {
  TASK_STATUS,
  type TaskStatus,
  type TaskStatusResponse,
} from "@/app/lib/task-status";
import SuitText from "@/app/ui/suit-text";
import HandPicker from "@/app/ui/hand-picker";
import EditorSection, { FieldError } from "../../ui/editor-section";
import RestrictionsPanel from "./restrictions-panel";
import { isComparison } from "../../lib/bodealer-form";
import CalculationEditor, {
  TASK_TYPES,
  calculationSummary,
} from "./calculation-editor";
import ResultsPanel from "./results-panel";
import styles from "./workbench.module.css";

const CONFIG_DEFAULTS = {
  taskType: "ONE_SIDED_BIDDING_LEVEL",
  contractLevel: "4",
  contractStrain: "S",
  contractDeclarer: "S",
  boardsK: "10",
  postmortem: "AUTO",
  hand: "- - - -",
};

function configurationSnapshot(values: Record<string, string>) {
  const normalized = { ...CONFIG_DEFAULTS, ...values };
  return JSON.stringify(
    Object.entries(normalized)
      .filter(([, value]) => value !== "")
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

export default function NewBoardForm() {
  // Reset the server action state too, so its task ID cannot restore cleared results.
  const [revision, setRevision] = useState(0);
  return (
    <AnalysisWorkspace
      key={revision}
      onClear={() => setRevision((current) => current + 1)}
    />
  );
}

function AnalysisWorkspace({ onClear }: { onClear: () => void }) {
  const initialState: NewTaskState = { message: null, errors: {}, values: {} };
  const [state, formAction, pending] = useActionState(
    createBodealerTask,
    initialState,
  );
  const [values, setValues] = useState<Record<string, string>>({});
  const [reportedTask, setReportedTask] = useState<{
    taskId: string;
    status: TaskStatus;
  }>();
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string>();
  const [fileMessage, setFileMessage] = useState<{
    kind: "success" | "error";
    text: string;
  }>();
  const [submittedConfiguration, setSubmittedConfiguration] =
    useState<string>();
  const [lastRun, setLastRun] = useState<{
    taskId: string;
    configuration?: string;
  }>();
  if (state?.taskId && state.taskId !== lastRun?.taskId) {
    setLastRun({ taskId: state.taskId, configuration: submittedConfiguration });
  }
  const [handRevision, setHandRevision] = useState(0);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>(
    {},
  );
  const [activeTab, setActiveTab] = useState<"setup" | "results">("setup");
  const previewData = new FormData();
  for (const [key, value] of Object.entries({
    ...CONFIG_DEFAULTS,
    ...values,
  })) {
    previewData.set(key, value);
  }
  const prepared = prepareTask(previewData);
  const validationErrors = Object.values(prepared.errors).flatMap(
    (items) => items ?? [],
  );
  const configText = prepared.configText;
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleTaskStatusChange = useCallback(
    (taskId: string, status: TaskStatus) => {
      setReportedTask({ taskId, status });
    },
    [],
  );

  const currentTaskStatus =
    state?.taskId && reportedTask?.taskId === state.taskId
      ? reportedTask.status
      : state?.taskId
        ? TASK_STATUS.RUNNING
        : undefined;
  const isTaskRunning = currentTaskStatus === TASK_STATUS.RUNNING;

  async function handleCancelTask() {
    if (!state?.taskId || !isTaskRunning) return;

    setIsCancelling(true);
    setCancelError(undefined);

    try {
      const res = await fetch(`/api/tasks/${state.taskId}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as
        | TaskStatusResponse
        | { error?: string };

      if (!res.ok) {
        throw new Error(
          "error" in data && data.error ? data.error : "Failed to cancel task",
        );
      }

      const status = data as TaskStatusResponse;
      setReportedTask({ taskId: state.taskId, status: status.status });
    } catch (error) {
      setCancelError(
        error instanceof Error ? error.message : "Failed to cancel task",
      );
    } finally {
      setIsCancelling(false);
    }
  }

  function handleValueChange(name: string, value: string) {
    setValues((currentValues) => {
      if (name === "taskType" && value !== currentValues.taskType) {
        const next: Record<string, string> = {
          ...currentValues,
          taskType: value,
        };
        for (const key of [
          "secondaryLevel",
          "secondaryStrain",
          "secondaryDeclarer",
          "secondaryDoubled",
          "ourVulnerability",
          "theirVulnerability",
        ])
          delete next[key];
        if (isComparison(value)) {
          const defending = value === "COMPETITIVE_GENERIC";
          const useHearts =
            currentValues.contractLevel === "3" &&
            currentValues.contractStrain === "NT";
          next.secondaryLevel = defending ? "3" : useHearts ? "4" : "3";
          next.secondaryStrain = defending || useHearts ? "H" : "NT";
          next.secondaryDeclarer = resolveRelativeSeat(
            FIXED_SEAT,
            defending ? "lho" : "partner",
          );
          next.ourVulnerability = "V";
          if (defending) {
            next.theirVulnerability = "V";
            next.secondaryDoubled = "no";
          }
        }
        return next;
      }
      return { ...currentValues, [name]: value };
    });
  }

  function clearRestrictions(prefix: string) {
    setValues((currentValues) =>
      Object.fromEntries(
        Object.entries(currentValues).filter(
          ([key]) => !key.startsWith(`${prefix}.`),
        ),
      ),
    );
  }

  function swapOpponentRestrictions() {
    setValues((currentValues) => {
      const nextValues = Object.fromEntries(
        Object.entries(currentValues).filter(
          ([key]) => !key.startsWith("lho.") && !key.startsWith("rho."),
        ),
      );

      for (const [key, value] of Object.entries(currentValues)) {
        if (key.startsWith("lho.")) {
          nextValues[`rho.${key.slice("lho.".length)}`] = value;
        } else if (key.startsWith("rho.")) {
          nextValues[`lho.${key.slice("rho.".length)}`] = value;
        }
      }

      return nextValues;
    });
  }

  function saveBoardFile() {
    if (!formRef.current) return;

    const formData = new FormData(formRef.current);
    const formValues = Object.fromEntries(
      [...formData.entries()].flatMap(([name, value]) =>
        typeof value === "string" ? [[name, value]] : [],
      ),
    );
    const contents = JSON.stringify(createBoardFile(formValues), null, 2);
    const url = URL.createObjectURL(
      new Blob([contents], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = boardFileName(formValues.name);
    link.click();
    URL.revokeObjectURL(url);
    setFileMessage({ kind: "success", text: "Board settings saved." });
  }

  async function loadBoardFile(file: File) {
    try {
      const loadedValues = parseBoardFile(await file.text());
      setValues(loadedValues);
      setTouchedFields({ name: true, hand: true });
      setHandRevision((revision) => revision + 1);
      setFileMessage({
        kind: "success",
        text: `Loaded settings from ${file.name}.`,
      });
    } catch (error) {
      setFileMessage({
        kind: "error",
        text:
          error instanceof Error ? error.message : "Could not load the file.",
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const compact = hasSubmitted || Boolean(lastRun);
  const stale = Boolean(
    lastRun && lastRun.configuration !== configurationSnapshot(values),
  );
  const errors = [
    ...Object.entries(prepared.errors).flatMap(([field, messages]) =>
      (field === "name" || field === "hand") && !touchedFields[field]
        ? []
        : (messages ?? []),
    ),
    ...submitErrors,
    ...(state?.message && !state.taskId
      ? [
          state.message,
          ...Object.values(state.errors ?? {}).flatMap((items) => items ?? []),
        ]
      : []),
  ];

  function beforeSubmit(event: FormEvent<HTMLFormElement>) {
    const formData = new FormData(event.currentTarget);
    const submission = prepareTask(formData);
    const errors = Object.values(submission.errors).flatMap(
      (items) => items ?? [],
    );
    if (errors.length) {
      event.preventDefault();
      setSubmitErrors(errors);
      setActiveTab("setup");
      return;
    }
    setSubmitErrors([]);
    setSubmittedConfiguration(configurationSnapshot(values));
    setFileMessage(undefined);
    setHasSubmitted(true);
    setActiveTab("results");
  }

  const renderRunButton = (placement: "header" | "panel") => (
    <button
      type="submit"
      form={formId}
      disabled={pending || isTaskRunning || isCancelling || !configText}
      className={`${styles.primaryAction} ${placement === "header" ? styles.headerRunButton : styles.panelRunButton}`}
      style={
        placement === "header"
          ? {
              width: 156,
              minWidth: 156,
              maxWidth: 156,
              height: 42,
              flex: "0 0 156px",
            }
          : undefined
      }
    >
      {pending ? "Starting…" : compact ? "Run again" : "Run analysis"}
      <span aria-hidden="true">{compact ? "↻" : "▶"}</span>
    </button>
  );

  return (
    <div
      className={`${styles.workspace} ${compact ? styles.workbench : styles.initial}`}
      data-mode={compact ? "workbench" : "setup"}
    >
      <header className={styles.toolbar}>
        <div>
          <h1>
            {compact
              ? values.name?.trim() || "Untitled analysis"
              : "Analysis setup"}
          </h1>
          <div className={styles.headerDetails}>
            <p>
              {compact
                ? calculationSummary(values)
                : "Configure the hand, restrictions and calculation, then run your analysis."}
            </p>
          </div>
        </div>
        <div
          className={styles.headerActions}
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: 7,
            maxWidth: "100%",
          }}
        >
          {state?.taskId && isTaskRunning && (
            <button
              type="button"
              className={styles.cancelTask}
              onClick={handleCancelTask}
              disabled={isCancelling}
            >
              {isCancelling ? "Cancelling…" : "Cancel task"}
            </button>
          )}
          {renderRunButton("header")}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void loadBoardFile(file);
            }}
          />
          <ConfigPreview
            configText={configText}
            fileName={prepared.fileName}
            errors={validationErrors}
          />
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            Load
          </button>
          <button type="button" onClick={saveBoardFile}>
            Save
          </button>
          <button type="button" onClick={onClear}>
            Clear
          </button>
        </div>
      </header>
      {fileMessage && (
        <p
          role={fileMessage.kind === "error" ? "alert" : "status"}
          className={
            fileMessage.kind === "error" ? "field-error" : styles.fileMessage
          }
        >
          {fileMessage.text}
        </p>
      )}
      {errors.length > 0 && (
        <div role="alert" className={styles.validation}>
          <strong>Check your setup</strong>
          <ul>
            {errors.map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
        </div>
      )}
      {cancelError && (
        <p role="alert" className="field-error">
          {cancelError}
        </p>
      )}
      <div
        className={styles.mobileTabs}
        role="tablist"
        aria-label="Analysis workspace"
        onKeyDown={(event) => {
          if (
            event.key === "ArrowLeft" ||
            event.key === "ArrowRight" ||
            event.key === "Home" ||
            event.key === "End"
          ) {
            event.preventDefault();
            const next =
              event.key === "Home"
                ? "setup"
                : event.key === "End"
                  ? "results"
                  : activeTab === "setup"
                    ? "results"
                    : "setup";
            setActiveTab(next);
            document.getElementById(`workspace-tab-${next}`)?.focus();
          }
        }}
      >
        <button
          id="workspace-tab-setup"
          role="tab"
          type="button"
          tabIndex={activeTab === "setup" ? 0 : -1}
          aria-selected={activeTab === "setup"}
          aria-controls="workspace-setup"
          onClick={() => setActiveTab("setup")}
        >
          Setup
        </button>
        <button
          id="workspace-tab-results"
          role="tab"
          type="button"
          tabIndex={activeTab === "results" ? 0 : -1}
          aria-selected={activeTab === "results"}
          aria-controls="workspace-results"
          onClick={() => setActiveTab("results")}
        >
          Results
        </button>
      </div>
      <form
        id={formId}
        ref={formRef}
        action={formAction}
        noValidate
        onSubmit={beforeSubmit}
        onBlur={(event) => {
          const target = event.target;
          if (target instanceof HTMLInputElement && target.name === "name") {
            setTouchedFields((current) => ({ ...current, name: true }));
          }
          if (target instanceof HTMLElement) {
            const handSection = target.closest(".hand-section");
            if (
              handSection &&
              event.relatedTarget instanceof Node &&
              !handSection.contains(event.relatedTarget)
            ) {
              setTouchedFields((current) => ({ ...current, hand: true }));
            }
          }
        }}
        className={styles.layout}
      >
        <section
          id="workspace-setup"
          className={`analysis-setup ${styles.setup}`}
          data-active={activeTab === "setup"}
          aria-label="Analysis setup"
        >
          <div className={styles.metadata}>
            <div>
              <label htmlFor="name">Name</label>
              <input
                id="name"
                name="name"
                value={values.name ?? ""}
                onChange={(event) =>
                  handleValueChange("name", event.target.value)
                }
                placeholder="Give this analysis a name"
                maxLength={100}
              />
              <FieldError errors={state?.errors?.name} />
            </div>
            <div>
              <label htmlFor="description">
                Description <span>optional</span>
              </label>
              <textarea
                id="description"
                name="description"
                rows={1}
                value={values.description ?? ""}
                onChange={(event) =>
                  handleValueChange("description", event.target.value)
                }
                placeholder="Bidding notes or assumptions…"
                maxLength={1000}
              />
              <FieldError errors={state?.errors?.description} />
            </div>
          </div>
          <div className={styles.sections}>
            <section
              className={styles.configuration}
              aria-label="Analysis configuration"
            >
              <header className={styles.configurationHeading}>
                <h2>Analysis configuration</h2>
              </header>
              <HandPicker
                key={handRevision}
                compact={compact}
                defaultHandText={values.hand}
                onHandChange={(hand) => handleValueChange("hand", hand)}
              />
              <EditorSection
                title="Calculation"
                compact={compact}
                collapsible
                initiallyCollapsed
                hideLabel="Hide calculation"
                editLabel="Edit calculation"
                className="calculation-section"
                summary={(open) => (
                  <button
                    type="button"
                    onClick={open}
                    className="calculation-summary"
                    aria-label="Edit calculation settings"
                  >
                    <strong>
                      <SuitText>
                        {calculationSummary(values).split(" · ")[0]}
                      </SuitText>
                    </strong>
                    <span>
                      {calculationSummary(values)
                        .split(" · ")
                        .slice(1)
                        .join(" · ")}
                      <small>
                        {
                          TASK_TYPES.find(
                            (t) =>
                              t.value ===
                              (values.taskType ?? CONFIG_DEFAULTS.taskType),
                          )?.label
                        }
                      </small>
                    </span>
                  </button>
                )}
              >
                <CalculationEditor
                  values={values}
                  onValueChange={handleValueChange}
                  errors={state?.errors}
                />
              </EditorSection>
            </section>
            <RestrictionsPanel
              compact={compact}
              values={values}
              onValueChange={handleValueChange}
              onClear={clearRestrictions}
              onSwap={swapOpponentRestrictions}
              errors={state?.errors?.general}
            />
          </div>
          <div className={styles.runBar}>
            {compact && stale && (
              <p className={styles.modified}>Settings modified</p>
            )}
            {renderRunButton("panel")}
            {!compact && (
              <p className={styles.runHint}>
                Select 13 cards and give your analysis a name to get started.
              </p>
            )}
          </div>
        </section>
        {compact && (
          <aside
            id="workspace-results"
            className={`results-column ${styles.results}`}
            data-active={activeTab === "results"}
            aria-label="Analysis results"
          >
            <ResultsPanel
              taskId={lastRun?.taskId}
              starting={pending}
              onStatusChange={handleTaskStatusChange}
              stale={stale}
            />
            <button
              type="button"
              className={styles.mobileEdit}
              onClick={() => setActiveTab("setup")}
            >
              Edit &amp; run again
            </button>
          </aside>
        )}
      </form>
    </div>
  );
}
