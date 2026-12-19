import { describe, expect, it } from "vitest";

import {
  birthdayLabel,
  contactLinks,
  contactsInOrder,
  jobYears,
  matchPerson,
  missingCountryCode,
  peopleFilterFromParams,
  profileHref,
  profileText,
  RELATION_GROUPS,
  relationLabel,
  RELATIONS,
  setMain,
  type ContactDraft,
  tagsForCard,
  workLine,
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
      instagram: null,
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
    ).toEqual({
      call: "tel:1234",
      whatsapp: null,
      email: null,
      instagram: null,
    });
  });
});

describe("birthdayLabel (from the server's next date)", () => {
  const today = "2026-12-10";
  it("says today, tomorrow, in N days (with the date), then the date", () => {
    expect(birthdayLabel({ next: today, age_next: 24 }, today)).toBe(
      "Birthday today · turns 24",
    );
    expect(birthdayLabel({ next: "2026-12-11", age_next: null }, today)).toBe(
      "Birthday tomorrow, 11 Dec",
    );
    expect(birthdayLabel({ next: "2026-12-15", age_next: 30 }, today)).toBe(
      "Birthday in 5 days, 15 Dec · turns 30",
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

describe("social profiles (decision 33)", () => {
  it("links each kind to its profile from the stored handle", () => {
    expect(profileHref("instagram", "sam.example")).toBe(
      "https://instagram.com/sam.example",
    );
    expect(profileHref("linkedin", "sam-example")).toBe(
      "https://www.linkedin.com/in/sam-example",
    );
    expect(profileHref("facebook", "sam.example")).toBe(
      "https://facebook.com/sam.example",
    );
    expect(profileHref("tiktok", "sam.example")).toBe(
      "https://www.tiktok.com/@sam.example",
    );
    expect(profileHref("telegram", "sam_example")).toBe(
      "https://t.me/sam_example",
    );
    expect(profileHref("website", "https://example.com/x")).toBe(
      "https://example.com/x",
    );
    expect(profileHref("email", "sam@example.com")).toBe(
      "mailto:sam@example.com",
    );
    expect(profileHref("phone", "0555 12 34 56", "+213555123456")).toBe(
      "tel:+213555123456",
    );
  });

  it("shows handles the way each network writes them", () => {
    expect(profileText("instagram", "sam.example")).toBe("@sam.example");
    expect(profileText("tiktok", "sam.example")).toBe("@sam.example");
    expect(profileText("telegram", "sam_example")).toBe("@sam_example");
    expect(profileText("linkedin", "sam-example")).toBe("sam-example");
    expect(profileText("website", "https://www.example.com/portfolio/")).toBe(
      "example.com/portfolio",
    );
    expect(profileText("phone", "0555 12 34 56")).toBe("0555 12 34 56");
  });

  it("adds Instagram to the quick contact links", () => {
    const links = contactLinks({
      main_phone: null,
      main_email: null,
      main_instagram: "sam.example",
    });
    expect(links.instagram).toBe("https://instagram.com/sam.example");
    expect(contactLinks({ main_phone: null, main_email: null }).instagram).toBe(
      null,
    );
  });
});

describe("family and friends (decision 32)", () => {
  it("every relation has a readable label in exactly one group", () => {
    const grouped = RELATION_GROUPS.flatMap((g) => g.relations);
    expect([...grouped].sort()).toEqual([...RELATIONS].sort());
    expect(relationLabel("best_friend")).toBe("Best friend");
    expect(relationLabel("in_law")).toBe("In-law");
    expect(relationLabel("fiance")).toBe("Fiancé(e)");
    expect(relationLabel("cousin")).toBe("Cousin");
  });

  it("links a name to the matching person in the book, never to self", () => {
    const people = [
      { id: "p1", full_name: "Kim Example" },
      { id: "p2", full_name: "Robin Example" },
    ];
    expect(matchPerson(" kim example ", people, "me")).toBe("p1");
    expect(matchPerson("Kim", people, "me")).toBe(null);
    expect(matchPerson("Kim Example", people, "p1")).toBe(null);
  });
});

describe("work history (decision 34)", () => {
  it("describes the years of a job", () => {
    const job = { start_year: null, end_year: null, is_current: false };
    expect(jobYears({ ...job, start_year: 2021, end_year: 2024 })).toBe(
      "2021 – 2024",
    );
    expect(jobYears({ ...job, start_year: 2023, is_current: true })).toBe(
      "2023 – now",
    );
    expect(jobYears({ ...job, is_current: true })).toBe("Now");
    expect(jobYears({ ...job, end_year: 2020 })).toBe("Until 2020");
    expect(jobYears({ ...job, start_year: 2020 })).toBe("From 2020");
    expect(jobYears({ ...job, start_year: 2022, end_year: 2022 })).toBe("2022");
    expect(jobYears(job)).toBe("");
  });

  it("says role and company in one line", () => {
    expect(workLine({ company: "Example Labs", role: "Engineer" })).toBe(
      "Engineer at Example Labs",
    );
    expect(workLine({ company: "Example Labs", role: null })).toBe(
      "Example Labs",
    );
  });
});

describe("people: round-2 review fixes", () => {
  it("links only a single exact match", async () => {
    const { matchPerson } = await import("./logic");
    const book = [
      { id: "a", full_name: "Sam Example" },
      { id: "b", full_name: "Sam Example" },
      { id: "c", full_name: "Kim Example" },
    ];
    expect(matchPerson("sam example", book, "x")).toBe(null);
    expect(matchPerson(" Kim Example ", book, "x")).toBe("c");
    expect(matchPerson("Kim Example", book, "c")).toBe(null);
  });

  it("a numeric Facebook profile links and reads well", async () => {
    const { profileHref, profileText } = await import("./logic");
    const v = "profile.php?id=100012345";
    expect(profileHref("facebook", v)).toBe(
      "https://facebook.com/profile.php?id=100012345",
    );
    expect(profileText("facebook", v)).toBe("Facebook profile");
  });
});

describe("missingCountryCode", () => {
  it("is true for a number typed without + or 00", () => {
    expect(missingCountryCode("0555 12 34 56")).toBe(true);
    expect(missingCountryCode(" 555123456")).toBe(true);
  });

  it("is false with a country code, or with no digits yet", () => {
    expect(missingCountryCode("+33 6 12 34 56 78")).toBe(false);
    expect(missingCountryCode("0033 6 12 34 56 78")).toBe(false);
    expect(missingCountryCode("")).toBe(false);
    expect(missingCountryCode("  ")).toBe(false);
  });
});

describe("tagsForCard (user test 5)", () => {
  const tags = [
    { kind: "hobby" as const, value: "Chess" },
    { kind: "like" as const, value: "Coffee" },
    { kind: "like" as const, value: "Tea" },
    { kind: "hobby" as const, value: "Reels" },
    { kind: "dislike" as const, value: "Olives" },
    { kind: "like" as const, value: "Olives" },
  ];

  it("puts the filtered tag first, matching its kind", () => {
    expect(
      tagsForCard(tags, { tag: "olives", tag_kind: "dislike" })[0],
    ).toEqual({ kind: "dislike", value: "Olives" });
    expect(
      tagsForCard(tags, { tag: "Olives", tag_kind: "like" }).slice(0, 2),
    ).toEqual([
      { kind: "like", value: "Olives" },
      { kind: "hobby", value: "Chess" },
    ]);
  });

  it("without a kind, every tag with that name comes first", () => {
    expect(
      tagsForCard(tags, { tag: "olives" })
        .slice(0, 2)
        .map((t) => t.kind),
    ).toEqual(["dislike", "like"]);
  });

  it("no filter keeps the order", () => {
    expect(tagsForCard(tags, {})).toEqual(tags);
  });
});

describe("contactsInOrder (Contacts section)", () => {
  const c = (kind: string, value: string, is_main = false) => ({
    kind,
    value,
    is_main,
  });

  it("phones come before emails, whatever order they were added in", () => {
    const list = [
      c("email", "lee@example.com", true),
      c("phone", "+213 555 000 001", true),
      c("instagram", "lee.example"),
      c("phone", "+213 555 000 002"),
    ];
    expect(contactsInOrder(list).map((x) => x.value)).toEqual([
      "+213 555 000 001",
      "+213 555 000 002",
      "lee@example.com",
      "lee.example",
    ]);
  });

  it("profiles of different kinds don't swap over a main flag", () => {
    const list = [
      c("linkedin", "lee-1"),
      c("instagram", "lee.example"),
      c("linkedin", "lee-2", true),
    ];
    expect(contactsInOrder(list).map((x) => x.value)).toEqual([
      "lee-2",
      "lee-1",
      "lee.example",
    ]);
  });

  it("the main one leads its kind; the rest keep their order", () => {
    const list = [
      c("phone", "+213 555 000 001"),
      c("phone", "+213 555 000 002"),
      c("phone", "+213 555 000 003", true),
    ];
    expect(contactsInOrder(list).map((x) => x.value)).toEqual([
      "+213 555 000 003",
      "+213 555 000 001",
      "+213 555 000 002",
    ]);
  });
});
