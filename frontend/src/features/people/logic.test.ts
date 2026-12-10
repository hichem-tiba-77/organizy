import { describe, expect, it } from "vitest";

import {
  birthdayLabel,
  contactLinks,
  peopleFilterFromParams,
  setMain,
  type ContactDraft,
} from "./logic";

describe("peopleFilterFromParams", () => {
  it("defaults to everyone by name", () => {
    expect(peopleFilterFromParams(new URLSearchParams())).toEqual({
      sort: "name",
    });
  });

  it("reads search, space or personal, tag and sort", () => {
    expect(
      peopleFilterFromParams(
        new URLSearchParams("q=sa&space=s1&tag=chess&kind=hobby&sort=birthday"),
      ),
    ).toEqual({
      q: "sa",
      space_id: "s1",
      tag: "chess",
      tag_kind: "hobby",
      sort: "birthday",
    });
    expect(
      peopleFilterFromParams(new URLSearchParams("space=personal")),
    ).toEqual({ personal: true, sort: "name" });
  });

  it("ignores an unknown sort", () => {
    expect(peopleFilterFromParams(new URLSearchParams("sort=age"))).toEqual({
      sort: "name",
    });
  });
});

describe("contactLinks", () => {
  it("uses the normalized phone for call and WhatsApp", () => {
    expect(
      contactLinks({
        main_phone: { value: "0555 00 00 00", e164: "+213555000000" },
        main_email: "sam@example.com",
      }),
    ).toEqual({
      call: "tel:+213555000000",
      whatsapp: "https://wa.me/213555000000",
      email: "mailto:sam@example.com",
    });
  });

  it("calls the number as entered when it couldn't be normalized, no WhatsApp", () => {
    expect(
      contactLinks({
        main_phone: { value: "12 34", e164: null },
        main_email: null,
      }),
    ).toEqual({ call: "tel:1234", whatsapp: null, email: null });
  });
});

describe("birthdayLabel (from the server's next date)", () => {
  const today = "2026-12-10";
  it("says today, tomorrow, in N days, then the date", () => {
    expect(birthdayLabel({ next: today, age_next: 24 }, today)).toBe(
      "Birthday today · turns 24",
    );
    expect(birthdayLabel({ next: "2026-12-11", age_next: null }, today)).toBe(
      "Birthday tomorrow",
    );
    expect(birthdayLabel({ next: "2026-12-15", age_next: 30 }, today)).toBe(
      "Birthday in 5 days · turns 30",
    );
    expect(birthdayLabel({ next: "2027-03-02", age_next: null }, today)).toBe(
      "Birthday 2 Mar",
    );
  });
});

describe("setMain (one main email and one main phone)", () => {
  const contacts: ContactDraft[] = [
    { kind: "email", label: "work", value: "a@example.com", is_main: true },
    { kind: "phone", label: null, value: "1", is_main: true },
    { kind: "email", label: "home", value: "b@example.com", is_main: false },
  ];

  it("moves the star within the same kind only", () => {
    expect(setMain(contacts, 2).map((c) => c.is_main)).toEqual([
      false,
      true,
      true,
    ]);
  });
});
