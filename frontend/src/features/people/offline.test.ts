import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";

import type { Person, PersonCard } from "@/lib/api";
import { qk } from "@/lib/query";

import { birthdayFromDraft } from "./editors";
import { contactProblem } from "./logic";
import {
  localBirthday,
  localPerson,
  showNewPerson,
  showPersonEdit,
} from "./offline";

const TODAY = "2026-12-22";
let client: QueryClient;
const cards = (filters: object) =>
  client.getQueryData<PersonCard[]>(qk.people({ ...filters }));

beforeEach(() => {
  client = new QueryClient();
  client.setQueryData(qk.meta, { today: TODAY });
  for (const f of [{ sort: "name" }, { space_id: "s1" }, { personal: true }])
    client.setQueryData(qk.people(f), []);
  showNewPerson(client, localPerson("p1", { full_name: "Sami Example" }));
});

describe("a profile edited offline", () => {
  it("shows the new details on the page and on the cards", () => {
    client.setQueryData<Person>(qk.person("p1"), (p) => ({
      ...p!,
      full_name: "Sami Example Jr",
      contacts: [
        {
          kind: "phone",
          label: null,
          value: "0000 00 00 00",
          value_e164: null,
          is_main: true,
        },
      ],
      jobs: [
        { company: "Old Example", role: null, is_current: false },
        { company: "Example Labs", role: "Engineer", is_current: true },
      ],
    }));
    const saved = showPersonEdit(client, "p1", {
      birthday: { day: 3, month: 1, year: 2000 },
    });
    expect(saved?.work).toEqual({ company: "Example Labs", role: "Engineer" });
    expect(cards({ sort: "name" })).toMatchObject([
      {
        full_name: "Sami Example Jr",
        main_phone: { value: "0000 00 00 00" },
        work: { company: "Example Labs" },
        birthday: { next: "2027-01-03", age_next: 27 },
      },
    ]);
  });

  it("moves between the lists of its spaces", () => {
    expect(cards({ personal: true })).toHaveLength(1);
    client.setQueryData<Person>(qk.person("p1"), (p) => ({
      ...p!,
      space_ids: ["s1"],
    }));
    showPersonEdit(client, "p1");
    expect(cards({ personal: true })).toEqual([]);
    expect(cards({ space_id: "s1" })).toHaveLength(1);
  });

  it("keeps the birthday when something else was edited, and can remove it", () => {
    showPersonEdit(client, "p1", { birthday: { day: 1, month: 2 } });
    expect(showPersonEdit(client, "p1")?.birthday?.next).toBe("2027-02-01");
    expect(showPersonEdit(client, "p1", { birthday: null })?.birthday).toBe(
      null,
    );
  });
});

describe("localBirthday", () => {
  it.each([
    [{ day: 22, month: 12, year: 2000 }, "2026-12-22", 26],
    [{ day: 21, month: 12, year: 2000 }, "2027-12-21", 27],
    [{ day: 29, month: 2 }, "2027-02-28", null],
  ])("%o comes next on %s", (b, next, age) =>
    expect(localBirthday(b, TODAY)).toMatchObject({ next, age_next: age }),
  );
});

describe("said while the form is open", () => {
  it.each([
    ["email", "sami@example.com", true],
    ["email", "sami@example", false],
    ["website", "https://example.com/me", true],
    ["website", "my site", false],
    ["instagram", "@sami.example", true],
    ["instagram", "https://instagram.com/sami.example", true],
    ["telegram", "sami example", false],
    ["phone", "0000 00 00 00", true],
  ] as const)("%s %s", (kind, value, ok) =>
    expect(contactProblem([{ kind, value }]) === null).toBe(ok),
  );

  it("a day that doesn't exist", () => {
    const parse = (day: string, month: string, year = "") =>
      birthdayFromDraft({ day, month, year }).ok;
    expect(parse("31", "4")).toBe(false);
    expect(parse("29", "2")).toBe(true);
    expect(parse("29", "2", "2001")).toBe(false);
    expect(parse("3", "5", "99")).toBe(false);
  });
});
