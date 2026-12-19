"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AddField } from "@/components/add-field";
import { CharsLeft } from "@/components/chars-left";
import { Button } from "@/components/ui/button";
import { useCreateDepartment } from "@/features/spaces/api";
import { cn } from "@/lib/utils";

export function AddDepartment({ spaceId }: { spaceId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const create = useCreateDepartment(spaceId);
  const refocus = useRef(false);
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open)
      slot.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);
  return (
    // Closed, it's narrow so it fits beside the columns on desktop instead of
    // being cut off at the board's edge; open, it scrolls itself into view.
    <div
      className={cn("lg:shrink-0", open ? "lg:w-[300px]" : "lg:w-44")}
      ref={slot}
    >
      {open ? (
        <div className="rounded-card bg-surface-sunken/70 p-3">
          {/* Stays open for the next one (several departments in a row);
              Cancel, Escape or tapping away with it empty closes it. */}
          <AddField
            autoFocus
            value={name}
            onChange={setName}
            maxLength={60}
            placeholder="Department name"
            label="New department name"
            submitAriaLabel="Add department"
            enterKeyHint="next"
            onSubmit={(value) =>
              create.mutateAsync(value).then((d) => {
                setName("");
                toast.success(`“${d.name}” added`, { id: "department-added" });
              })
            }
            onCancel={() => {
              refocus.current = true;
              setName("");
              setOpen(false);
            }}
            onBlur={() => !name.trim() && setOpen(false)}
          />
          <CharsLeft value={name} max={60} />
        </div>
      ) : (
        <Button
          ref={(el) => {
            if (el && refocus.current) {
              refocus.current = false;
              el.focus();
            }
          }}
          variant="outline"
          className="w-full border-dashed lg:h-11"
          onClick={() => setOpen(true)}
        >
          <Plus /> Department
        </Button>
      )}
    </div>
  );
}
