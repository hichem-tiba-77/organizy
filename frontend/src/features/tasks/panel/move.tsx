"use client";

import { ArrowLeft } from "lucide-react";
import { useState } from "react";

import { SpacePicker } from "@/components/space-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useSpace, useSpaceMap } from "@/features/spaces/api";
import type { MoveTarget } from "@/features/tasks/api";
import { spaceStyle } from "@/lib/spaces";
import { cn } from "@/lib/utils";

export function DepartmentChips({
  spaceId,
  value,
  onChange,
}: {
  spaceId: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const space = useSpace(spaceId);
  if (space.isPending) {
    return <Skeleton className="h-12 w-40 rounded-full lg:h-10" />;
  }
  const departments = space.data?.departments ?? [];
  const options = [
    { id: null, name: "No department" },
    ...[...departments].sort((a, b) => a.position - b.position),
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Department"
      className="flex flex-wrap gap-2"
      style={spaceStyle(space.data?.color)}
    >
      {options.map((d) => (
        <button
          key={d.id ?? "none"}
          type="button"
          role="radio"
          aria-checked={value === d.id}
          onClick={() => onChange(d.id)}
          className={cn(
            "h-12 rounded-full border px-3 text-meta font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:h-10",
            value === d.id
              ? "border-space bg-space/15 text-text"
              : "border-subtle bg-surface text-muted-text hover:text-text",
          )}
        >
          {d.name}
        </button>
      ))}
    </div>
  );
}

/** Pick a space and a department (decision 10: another space starts in "No department"). */
export function MoveView({
  current,
  onMove,
  onBack,
}: {
  current: MoveTarget;
  /** names: for the toast ("Moved to Horizon · Events"). */
  onMove: (
    to: MoveTarget,
    names: { space: string; department: string | null },
  ) => void;
  onBack: () => void;
}) {
  const [spaceId, setSpaceId] = useState(current.spaceId);
  const [departmentId, setDepartmentId] = useState(current.departmentId);
  // Departments: loaded by DepartmentChips below (same query); the name from
  // the space list, which is there even before that loads.
  const target = useSpace(spaceId).data;
  const spaceName = useSpaceMap().get(spaceId)?.name;
  const unchanged =
    spaceId === current.spaceId && departmentId === current.departmentId;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Back to the task"
          onClick={onBack}
        >
          <ArrowLeft />
        </Button>
        <h3 className="text-section font-semibold">Move task</h3>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-meta font-medium text-muted-text">Space</span>
        <SpacePicker
          value={spaceId}
          onChange={(id) => {
            if (!id) return;
            setSpaceId(id);
            setDepartmentId(null);
          }}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-meta font-medium text-muted-text">
          Department
        </span>
        <DepartmentChips
          spaceId={spaceId}
          value={departmentId}
          onChange={setDepartmentId}
        />
      </div>
      <Button
        size="lg"
        disabled={unchanged}
        onClick={() =>
          onMove(
            { spaceId, departmentId },
            {
              space: spaceName ?? target?.name ?? "space",
              department:
                target?.departments.find((d) => d.id === departmentId)?.name ??
                null,
            },
          )
        }
      >
        Move here
      </Button>
    </div>
  );
}
