"use client";

import {
  FIXED_SEAT,
  declarerOptions,
  resolveRelativeSeat,
} from "../../lib/seats";
import { FieldError } from "../../ui/editor-section";
import styles from "./calculation-editor.module.css";

import { isComparison } from "../../lib/bodealer-form";
export const TASK_TYPES = [
  { value: "FIXED_ONE_HAND", label: "Fixed one hand", enabled: false },
  { value: "FOUR_HANDS_TASK", label: "Four hands task", enabled: false },
  { value: "FILTERING_ONLY", label: "Filtering only", enabled: false },
  {
    value: "ONE_SIDED_BIDDING_LEVEL",
    label: "Single contract",
    enabled: true,
  },
  {
    value: "ONE_SIDED_DENOMINATION",
    label: "Compare our contracts",
    enabled: true,
  },
  {
    value: "COMPETITIVE_GENERIC",
    label: "Bid vs defend",
    enabled: true,
  },
  { value: "SEEK_OPENING_LEAD", label: "Seek opening lead", enabled: true },
] as const;

const CONTRACT_LEVELS = ["1", "2", "3", "4", "5", "6", "7"] as const;
const CONTRACT_STRAINS = ["C", "D", "H", "S", "NT"] as const;
const POSTMORTEM_MODES = ["AUTO", "SUIT"] as const;

const STRAIN_LABELS: Record<(typeof CONTRACT_STRAINS)[number], string> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
  NT: "NT",
};

const STRAIN_COLORS: Record<(typeof CONTRACT_STRAINS)[number], string> = {
  S: "suit-black",
  H: "suit-red",
  D: "suit-red",
  C: "suit-black",
  NT: "text-blue-700",
};

export function calculationSummary(values: Record<string, string>) {
  const strain = values.contractStrain ?? "S";
  const label = STRAIN_LABELS[strain as keyof typeof STRAIN_LABELS] ?? strain;
  const declarer = (values.contractDeclarer ?? "S") === "N" ? "North" : "South";
  const boards = Number(values.boardsK ?? "10") * 1000;
  if (isComparison(values.taskType)) {
    const second =
      STRAIN_LABELS[values.secondaryStrain as keyof typeof STRAIN_LABELS] ??
      values.secondaryStrain;
    const defend = values.taskType === "COMPETITIVE_GENERIC";
    const vulnerability = values.ourVulnerability === "N" ? "NV" : "V";
    const other = defend
      ? values.theirVulnerability === "N"
        ? "NV"
        : "V"
      : vulnerability;
    return `${values.contractLevel ?? "4"}${label} ${values.contractDeclarer ?? "S"} vs ${values.secondaryLevel}${second}${defend && values.secondaryDoubled === "yes" ? "X" : ""} ${values.secondaryDeclarer} · ${defend ? vulnerability + "/" + other : vulnerability} · ${boards.toLocaleString("en-US")} deals · ${values.postmortem ?? "AUTO"}`;
  }
  return `${values.contractLevel ?? "4"}${label} · ${declarer} declares · ${Number.isFinite(boards) ? boards.toLocaleString("en-US") : "—"} deals · ${values.postmortem ?? "AUTO"}`;
}

type Controls = {
  values: Record<string, string>;
  onValueChange: (name: string, value: string) => void;
};

function ContractSelector({
  values,
  onValueChange,
  title,
  opponents = false,
}: Controls & { title?: string; opponents?: boolean }) {
  const levelName = opponents ? "secondaryLevel" : "contractLevel";
  const strainName = opponents ? "secondaryStrain" : "contractStrain";
  const contractLevel = values[levelName] ?? (opponents ? "3" : "4");
  const contractStrain = values[strainName] ?? (opponents ? "H" : "S");
  return (
    <>
      <input type="hidden" name={levelName} value={contractLevel} />
      <input type="hidden" name={strainName} value={contractStrain} />
      <div className={styles.contractSelector}>
        <div className={styles.choices}>
          <div role="group" aria-label="Level">
            <span className={styles.rowLabel}>Level</span>
            <div className={styles.levels}>
              {CONTRACT_LEVELS.map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={contractLevel === level}
                  onClick={() => onValueChange(levelName, level)}
                  className={styles.option}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Strain">
            <span className={styles.rowLabel}>Strain</span>
            <div className={styles.strains}>
              {CONTRACT_STRAINS.map((strain) => (
                <button
                  key={strain}
                  type="button"
                  aria-pressed={contractStrain === strain}
                  onClick={() => onValueChange(strainName, strain)}
                  className={styles.option}
                >
                  <span
                    className={`${strain === "NT" ? "" : styles.strainGlyph} ${strain === "H" || strain === "D" ? styles.redSuit : ""}`}
                  >
                    {STRAIN_LABELS[strain]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <output
          className={styles.preview}
          aria-label={title ? title + " preview" : "Selected contract"}
          aria-live="polite"
        >
          {title ? (
            <span>{title}</span>
          ) : (
            <span className={styles.rowLabel}>Selected contract</span>
          )}
          <strong>
            {contractLevel}
            <span
              className={
                STRAIN_COLORS[contractStrain as keyof typeof STRAIN_COLORS]
              }
            >
              {STRAIN_LABELS[contractStrain as keyof typeof STRAIN_LABELS] ??
                contractStrain}
            </span>
            {opponents && values.secondaryDoubled === "yes" && "X"}
          </strong>
        </output>
      </div>
    </>
  );
}

function Segments({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [string, string])[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className={styles.segmentField} role="group" aria-label={label}>
      <span className={styles.rowLabel}>{label}</span>
      <div className={styles.segments}>
        {options.map(([key, text]) => (
          <button
            key={key}
            type="button"
            className={styles.option}
            aria-pressed={key === value}
            onClick={() => onChange(key)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function BidVsDefend(controls: Controls) {
  const { values, onValueChange } = controls;
  const ours = values.ourVulnerability ?? "V";
  const theirs = values.theirVulnerability ?? "V";
  const doubled = values.secondaryDoubled ?? "no";
  return (
    <>
      <div className={styles.contracts}>
        {[false, true].map((opponents) => {
          const title = opponents ? "Their contract" : "Our contract";
          const name = opponents ? "secondaryDeclarer" : "contractDeclarer";
          const declarer =
            values[name] ??
            resolveRelativeSeat(FIXED_SEAT, opponents ? "lho" : "partner");
          return (
            <section key={title} aria-label={title} className={styles.panel}>
              <ContractSelector
                {...controls}
                title={title}
                opponents={opponents}
              />
              <input type="hidden" name={name} value={declarer} />
              <Segments
                label="Declarer"
                options={declarerOptions(FIXED_SEAT, opponents)}
                value={declarer}
                onChange={(value) => onValueChange(name, value)}
              />
              {opponents && (
                <>
                  <input
                    type="hidden"
                    name="secondaryDoubled"
                    value={doubled}
                  />
                  <Segments
                    label="Defense"
                    options={[
                      ["no", "Undoubled"],
                      ["yes", "Doubled"],
                    ]}
                    value={doubled}
                    onChange={(value) =>
                      onValueChange("secondaryDoubled", value)
                    }
                  />
                </>
              )}
            </section>
          );
        })}
      </div>
      <input type="hidden" name="ourVulnerability" value={ours} />
      <input type="hidden" name="theirVulnerability" value={theirs} />
      <Segments
        label="Vulnerability"
        options={[
          ["NN", "None"],
          ["VN", "Us"],
          ["NV", "Them"],
          ["VV", "Both"],
        ]}
        value={ours + theirs}
        onChange={(value) => {
          onValueChange("ourVulnerability", value[0]);
          onValueChange("theirVulnerability", value[1]);
        }}
      />
    </>
  );
}

export default function CalculationEditor({
  values,
  onValueChange: handleValueChange,
  errors,
}: {
  values: Record<string, string>;
  onValueChange: (name: string, value: string) => void;
  errors?: { boardsK?: string[]; calculation?: string[] };
}) {
  const defending = values.taskType === "COMPETITIVE_GENERIC";
  const comparing = isComparison(values.taskType);
  function choice(
    name: string,
    label: string,
    options: readonly (readonly [string, string])[],
  ) {
    return (
      <div>
        <label htmlFor={name} className="font-medium">
          {label}
        </label>
        <select
          id={name}
          name={name}
          value={values[name] ?? options[0][0]}
          onChange={(e) => handleValueChange(name, e.target.value)}
          className="w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 focus:ring-2 focus:ring-blue-500"
        >
          {options.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </div>
    );
  }
  const vulnerability = [
    ["V", "Vulnerable"],
    ["N", "Non-vulnerable"],
  ] as const;
  const controls = { values, onValueChange: handleValueChange };
  return (
    <div className="calculation-fields">
      <div className="contents">
        <div>
          <label
            htmlFor="taskType"
            className="block text-sm font-medium text-gray-900"
          >
            Task type
          </label>
          <select
            id="taskType"
            name="taskType"
            value={values.taskType ?? "ONE_SIDED_BIDDING_LEVEL"}
            onChange={(e) => handleValueChange("taskType", e.target.value)}
            className="mt-2 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            {TASK_TYPES.map((taskType) => (
              <option
                key={taskType.value}
                value={taskType.value}
                disabled={!taskType.enabled}
              >
                {taskType.label}
                {taskType.enabled ? "" : " (not available yet)"}
              </option>
            ))}
          </select>
        </div>

        {!defending && (
          <div className={styles.contractField}>
            <span className="block text-sm font-medium text-gray-900">
              {comparing ? "Our bid" : "Contract"}
            </span>
            <ContractSelector {...controls} />
          </div>
        )}
      </div>

      {defending && <BidVsDefend {...controls} />}
      <div className={defending ? styles.shared : "run-settings space-y-3"}>
        {!defending && (
          <>
            <div>
              <label
                htmlFor="contractDeclarer"
                className="block text-sm font-medium text-gray-900"
              >
                Declarer
              </label>
              <select
                id="contractDeclarer"
                name="contractDeclarer"
                value={values.contractDeclarer ?? "S"}
                onChange={(event) =>
                  handleValueChange("contractDeclarer", event.target.value)
                }
                className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="N">We (North)</option>
                <option value="S">Partner (South)</option>
              </select>
            </div>
            {comparing && (
              <>
                {choice("ourVulnerability", "Our side", vulnerability)}
                <h3 className="border-t pt-3 text-sm font-semibold">
                  Alternative contract
                </h3>
                {choice(
                  "secondaryLevel",
                  "Level",
                  CONTRACT_LEVELS.map((level) => [level, level]),
                )}
                {choice(
                  "secondaryStrain",
                  "Strain",
                  CONTRACT_STRAINS.map((strain) => [
                    strain,
                    STRAIN_LABELS[strain],
                  ]),
                )}
                {choice("secondaryDeclarer", "Declared by", [
                  ["S", "Partner (South)"],
                  ["N", "We (North)"],
                ])}
                <hr />
              </>
            )}
          </>
        )}
        <div>
          <label
            htmlFor="boardsK"
            className="block text-sm font-medium text-gray-900"
          >
            Boards
          </label>

          <div className="mt-2 flex items-center gap-3">
            <input
              id="boardsK"
              name="boardsK"
              type="number"
              min={1}
              max={200}
              value={values.boardsK ?? "10"}
              onChange={(e) => handleValueChange("boardsK", e.target.value)}
              className="h-10 w-28 rounded-md border border-gray-300 bg-white px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <span className="text-sm text-gray-600">thousands</span>
          </div>
        </div>

        <div>
          <label
            htmlFor="postmortem"
            className="block text-sm font-medium text-gray-900"
          >
            Postmortem
          </label>
          <select
            id="postmortem"
            name="postmortem"
            value={values.postmortem ?? "AUTO"}
            onChange={(e) => handleValueChange("postmortem", e.target.value)}
            className="mt-2 h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            {POSTMORTEM_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>
        </div>
      </div>

      <FieldError errors={errors?.boardsK} />
      <FieldError errors={errors?.calculation} />
    </div>
  );
}
