"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import type { JobEntry } from "@/lib/api";
import { type CustomField } from "./api";

import { RemoveButton, rowCard } from "./editor-parts";

// --- Work (decision 34) --------------------------------------------------------------

/** A job as typed: years stay text until saved. */
export type JobDraft = {
  company: string;
  role: string;
  start: string;
  end: string;
  current: boolean;
};

export const jobDraftOf = (j: JobEntry): JobDraft => ({
  company: j.company,
  role: j.role ?? "",
  start: j.start_year ? String(j.start_year) : "",
  end: j.end_year ? String(j.end_year) : "",
  current: j.is_current ?? false,
});

/** Drafts → API body, or the first problem to show. Empty rows are dropped. */
export function jobsFromDrafts(
  drafts: JobDraft[],
): { ok: true; value: JobEntry[] } | { ok: false; error: string } {
  const jobs: JobEntry[] = [];
  for (const d of drafts) {
    const company = d.company.trim();
    if (!company && !d.role.trim()) continue;
    if (!company) return { ok: false, error: "Each job needs a company" };
    const year = (v: string) => (v ? Number(v) : null);
    const start = year(d.start);
    const end = d.current ? null : year(d.end);
    for (const y of [start, end])
      if (y !== null && (y < 1900 || y > 2100))
        return { ok: false, error: "Use a year like 2024" };
    if (start && end && end < start)
      return { ok: false, error: `${company}: the end is before the start` };
    jobs.push({
      company,
      role: d.role.trim() || null,
      start_year: start,
      end_year: end,
      is_current: d.current,
    });
  }
  return { ok: true, value: jobs };
}

export function YearInput({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      placeholder={label}
      maxLength={4}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      className="w-20 bg-surface text-text"
    />
  );
}

export function JobsEditor({
  value,
  onChange,
}: {
  value: JobDraft[];
  onChange: (value: JobDraft[]) => void;
}) {
  const [fresh, setFresh] = useState(-1); // the row just added
  const set = (i: number, patch: Partial<JobDraft>) =>
    onChange(value.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <div className="flex flex-col gap-3">
      {value.map((d, i) => (
        <div key={i} className={rowCard}>
          <div className="flex items-center gap-2">
            <Input
              autoFocus={i === fresh}
              aria-label="Company"
              placeholder="Company or organisation"
              maxLength={120}
              value={d.company}
              onChange={(e) => set(i, { company: e.target.value })}
              className="min-w-0 flex-1 bg-surface text-text"
            />
            <RemoveButton
              label={`Remove ${d.company || "job"}`}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            />
          </div>
          <Input
            aria-label="Role"
            placeholder="Role (designer, intern…)"
            maxLength={120}
            value={d.role}
            onChange={(e) => set(i, { role: e.target.value })}
            className="bg-surface text-text"
          />
          <div className="flex flex-wrap items-center gap-2">
            <YearInput
              label="From"
              value={d.start}
              onChange={(start) => set(i, { start })}
            />
            <span className="text-muted-text" aria-hidden>
              –
            </span>
            {d.current ? (
              <span className="flex h-12 w-20 items-center px-2 text-meta text-muted-text lg:h-9">
                now
              </span>
            ) : (
              <YearInput
                label="To"
                value={d.end}
                onChange={(end) => set(i, { end })}
              />
            )}
            <label className="flex min-h-12 cursor-pointer items-center gap-2.5 px-1 text-meta font-medium text-text lg:min-h-9">
              <Checkbox
                checked={d.current}
                onCheckedChange={(on) =>
                  set(i, { current: on === true, end: "" })
                }
                className="size-5"
              />
              Works here now
            </label>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => {
          setFresh(value.length);
          onChange([
            ...value,
            {
              company: "",
              role: "",
              start: "",
              end: "",
              // A first job is most likely the current one.
              current: value.length === 0,
            },
          ]);
        }}
      >
        <Plus /> Job
      </Button>
    </div>
  );
}

export function CustomFieldsEditor({
  value,
  onChange,
}: {
  value: CustomField[];
  onChange: (value: CustomField[]) => void;
}) {
  const [fresh, setFresh] = useState(-1); // the row just added
  const set = (i: number, patch: Partial<CustomField>) =>
    onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className="flex flex-col gap-2">
      {value.map((f, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            autoFocus={i === fresh}
            aria-label="Label"
            placeholder="Label"
            maxLength={50}
            value={f.label}
            onChange={(e) => set(i, { label: e.target.value })}
            className="w-32 text-text"
          />
          <Input
            aria-label="Value"
            placeholder="Value"
            maxLength={500}
            value={f.value}
            onChange={(e) => set(i, { value: e.target.value })}
            className="min-w-0 flex-1 text-text"
          />
          <RemoveButton
            label={`Remove ${f.label || "field"}`}
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        className="self-start"
        onClick={() => {
          setFresh(value.length);
          onChange([...value, { label: "", value: "" }]);
        }}
      >
        <Plus /> Field
      </Button>
    </div>
  );
}
