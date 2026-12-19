import { describe, expect, it } from "vitest";

import { jobDraftOf, jobsFromDrafts, type JobDraft } from "./job-editors";

const draft = (over: Partial<JobDraft>): JobDraft => ({
  company: "Example Labs",
  role: "",
  start: "",
  end: "",
  current: false,
  ...over,
});

describe("jobsFromDrafts", () => {
  it("trims, turns years into numbers and drops empty rows", () => {
    const out = jobsFromDrafts([
      draft({
        company: " Example Labs ",
        role: " Designer ",
        start: "2023",
        current: true,
      }),
      draft({ company: " ", role: " " }),
    ]);
    expect(out).toEqual({
      ok: true,
      value: [
        {
          company: "Example Labs",
          role: "Designer",
          start_year: 2023,
          end_year: null,
          is_current: true,
        },
      ],
    });
  });

  it("a current job never sends an end year", () => {
    const out = jobsFromDrafts([draft({ end: "2020", current: true })]);
    expect(out.ok && out.value[0].end_year).toBe(null);
  });

  it("catches an end before the start, a role without a company, odd years", () => {
    expect(
      jobsFromDrafts([draft({ start: "2022", end: "2020" })]),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("before the start"),
    });
    expect(
      jobsFromDrafts([draft({ company: "", role: "Intern" })]),
    ).toMatchObject({
      ok: false,
    });
    expect(jobsFromDrafts([draft({ start: "24" })])).toMatchObject({
      ok: false,
    });
  });

  it("round-trips a saved job", () => {
    const job = {
      company: "Example Labs",
      role: null,
      start_year: 2021,
      end_year: 2024,
      is_current: false,
    };
    expect(jobsFromDrafts([jobDraftOf(job)])).toEqual({
      ok: true,
      value: [job],
    });
  });
});
