"use client";

import { Inbox, Plus } from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarStack } from "@/components/avatar";
import { Card, SectionHeader } from "@/components/card";
import {
  DueChip,
  PriorityPill,
  RepeatIcon,
  StatusPill,
  WeightChip,
} from "@/components/pills";
import { ProgressBar, ProgressRing } from "@/components/progress";
import { SpaceBadge, SpaceDot } from "@/components/space";
import { EmptyState, SkeletonCard } from "@/components/states";
import { TagChip } from "@/components/tag-chip";
import { ThemeSwitch } from "@/components/theme";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SPACE_COLORS, spaceStyle } from "@/lib/spaces";

const TODAY = "2026-12-10";

const NEUTRALS = [
  "bg",
  "surface",
  "surface-raised",
  "surface-sunken",
  "border-subtle",
  "border-strong",
  "text",
  "text-muted",
  "text-faint",
];
const SEMANTIC = [
  "primary",
  "primary-soft",
  "danger",
  "danger-soft",
  "waiting",
  "waiting-soft",
  "success",
  "success-soft",
];

function Swatch({ name }: { name: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div
        className="h-10 rounded-lg ring-1 ring-black/5 dark:ring-white/10"
        style={{ background: `var(--${name})` }}
      />
      <span className="text-micro text-muted-text">{name}</span>
    </div>
  );
}

function Block({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-micro font-semibold tracking-wide text-faint uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Showcase() {
  return (
    <div className="flex flex-col gap-8 bg-bg p-4 text-text md:p-8">
      <Block title="Neutrals">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {NEUTRALS.map((n) => (
            <Swatch key={n} name={n} />
          ))}
        </div>
      </Block>
      <Block title="Semantic (meaning only)">
        <div className="grid grid-cols-4 gap-3">
          {SEMANTIC.map((n) => (
            <Swatch key={n} name={n} />
          ))}
        </div>
      </Block>
      <Block title="Space palette">
        <div className="grid grid-cols-5 gap-3">
          {SPACE_COLORS.map((c) => (
            <Swatch key={c} name={`space-${c}`} />
          ))}
        </div>
      </Block>

      <Block title="Typography">
        <div className="flex flex-col gap-1">
          <p className="text-title font-semibold md:text-title-lg">
            Page title 24 / 28
          </p>
          <p className="text-section font-semibold">Section 17/24</p>
          <p className="text-body">
            Body 15/22: the quick brown fox jumps over the lazy dog.
          </p>
          <p className="text-meta text-muted-text">Meta 13/18 muted</p>
          <p className="text-micro font-medium">
            Micro 12/16 · tabular 0123456789%
          </p>
        </div>
      </Block>

      <Block title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button>
            <Plus /> New task
          </Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Delete</Button>
          <Button size="icon" variant="ghost" aria-label="Add">
            <Plus />
          </Button>
        </div>
      </Block>

      <Block title="Inputs">
        <div className="flex flex-col gap-3">
          <Input placeholder="Capture an idea…" aria-label="Example input" />
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2">
              <Checkbox defaultChecked /> Step done
            </label>
            <label className="flex items-center gap-2">
              <Switch defaultChecked /> Switch
            </label>
            <ThemeSwitch />
          </div>
        </div>
      </Block>

      <Block title="Status · priority · due · weight">
        <div className="flex flex-wrap gap-2">
          <StatusPill status="todo" />
          <StatusPill status="in_progress" />
          <StatusPill status="waiting" />
          <StatusPill status="done" />
        </div>
        <div className="flex flex-wrap gap-2">
          <PriorityPill priority="low" />
          <PriorityPill priority="medium" />
          <PriorityPill priority="high" />
          <WeightChip weight={1} />
          <WeightChip weight={2} />
          <WeightChip weight={3} />
          <RepeatIcon />
        </div>
        <div className="flex flex-wrap gap-2">
          <DueChip due="2026-12-07" today={TODAY} />
          <DueChip due={TODAY} today={TODAY} />
          <DueChip due="2026-12-11" today={TODAY} />
          <DueChip due="2026-12-14" today={TODAY} />
          <DueChip due="2027-01-20" today={TODAY} />
        </div>
      </Block>

      <Block title="Spaces">
        <div className="flex flex-wrap items-center gap-2">
          <SpaceDot color="indigo" />
          <SpaceBadge name="Horizon" color="indigo" icon="🚀" />
          <SpaceBadge name="Yacine Academy" color="pink" icon="🎓" />
          <SpaceBadge name="Studies" color="teal" icon="📚" />
          <SpaceBadge name="Career" color="violet" />
        </div>
      </Block>

      <Block title="Progress">
        <div className="flex items-center gap-4" style={spaceStyle("indigo")}>
          <ProgressRing value={64} />
          <ProgressRing value={100} size={64} stroke={6} />
          <div className="flex flex-1 flex-col gap-3">
            <ProgressBar value={38} />
            <ProgressBar value={100} done />
          </div>
        </div>
      </Block>

      <Block title="People">
        <div className="flex items-center gap-3">
          <Avatar name="Sample Person" size="lg" />
          <Avatar name="Alex Doe" />
          <Avatar name="Rim Example" size="sm" />
          <AvatarStack
            people={[
              { id: "1", name: "Alex Doe" },
              { id: "2", name: "Sam Roe" },
              { id: "3", name: "Rim Example" },
              { id: "4", name: "Kai Test" },
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <TagChip kind="hobby" value="Chess" />
          <TagChip kind="like" value="Couscous" />
          <TagChip
            kind="dislike"
            value="Olives"
            onRemove={() => toast("Removed")}
          />
        </div>
      </Block>

      <Block title="Cards">
        <Card className="flex flex-col gap-3 p-4" style={spaceStyle("indigo")}>
          <div className="flex items-start gap-2">
            <span className="mt-1.5 h-4 w-1 shrink-0 rounded-full bg-space" />
            <p className="flex-1 font-medium">English Coffee</p>
            <PriorityPill priority="high" showLabel={false} />
          </div>
          <ProgressBar value={36} />
          <div className="flex flex-wrap items-center gap-2">
            <DueChip due="2026-12-03" today={TODAY} />
            <StatusPill status="in_progress" />
            <span className="ml-auto text-micro text-muted-text tabular-nums">
              2/5 steps
            </span>
          </div>
        </Card>
        <SectionHeader title="Waiting" count={2} />
        <SkeletonCard />
        <EmptyState
          icon={Inbox}
          title="Inbox zero"
          hint="Capture ideas as they come; sort them later."
          action={
            <Button
              size="sm"
              onClick={() =>
                toast.success("Saved", {
                  action: { label: "Undo", onClick: () => {} },
                })
              }
            >
              Show a toast
            </Button>
          }
        />
      </Block>
    </div>
  );
}

export function DesignSystem() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="light">
        <Showcase />
      </div>
      <div className="dark">
        <Showcase />
      </div>
    </div>
  );
}
