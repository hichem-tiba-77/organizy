import { describe, expect, it } from "vitest";

import { deleteSummary } from "./logic";

const preview = {
  tasks: 3,
  steps: 5,
  ideas: 4,
  departments: 2,
  events_unlinked: 0,
  people_unlinked: 1,
};

describe("deleteSummary", () => {
  it("lists what goes and what stays, skipping zeros", () => {
    expect(deleteSummary(preview, 4)).toEqual([
      "3 tasks and their 5 steps deleted",
      "4 ideas deleted",
      "2 departments deleted",
      "1 person kept, unlinked",
    ]);
  });

  it("says when some ideas are archived or converted (not on the page)", () => {
    expect(deleteSummary({ ...preview, ideas: 4 }, 1)[1]).toBe(
      "4 ideas deleted, 3 of them archived or converted",
    );
  });

  it("handles an empty space and singulars", () => {
    expect(
      deleteSummary(
        {
          ...preview,
          tasks: 0,
          steps: 0,
          ideas: 0,
          departments: 0,
          people_unlinked: 0,
        },
        0,
      ),
    ).toEqual(["Nothing inside: just the space"]);
    expect(
      deleteSummary({ ...preview, tasks: 1, steps: 0 }, undefined)[0],
    ).toBe("1 task deleted");
  });
});
