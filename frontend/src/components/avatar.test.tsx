import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Avatar, AvatarStack, initials } from "./avatar";

describe("initials", () => {
  it("takes the first and last name's first letters", () => {
    expect(initials("sam  q.  roe")).toBe("SR");
    expect(initials("Sam")).toBe("S");
    expect(initials("   ")).toBe("?");
  });
});

describe("Avatar", () => {
  it("without a photo: initials, named after the person", () => {
    render(<Avatar name="Sam Roe" />);
    expect(screen.getByRole("img", { name: "Sam Roe" })).toHaveTextContent(
      "SR",
    );
  });

  it("the extra-small size shows one letter", () => {
    render(<Avatar name="Sam Roe" size="xs" />);
    expect(screen.getByRole("img", { name: "Sam Roe" })).toHaveTextContent(
      /^S$/,
    );
  });

  it("with a photo: the photo, with the name as alt text", () => {
    render(<Avatar name="Sam Roe" photoUrl="/api/people/p-1/photo" />);
    expect(screen.getByRole("img", { name: "Sam Roe" })).toHaveAttribute(
      "src",
      "/api/people/p-1/photo",
    );
  });

  it("a photo that can't load (offline): back to the initials", () => {
    render(<Avatar name="Sam Roe" photoUrl="/api/people/p-1/photo" />);
    fireEvent.error(screen.getByRole("img", { name: "Sam Roe" }));
    expect(screen.getByRole("img", { name: "Sam Roe" })).toHaveTextContent(
      "SR",
    );
  });

  it("decorative: hidden from screen readers, photo or initials", () => {
    const { container } = render(
      <>
        <Avatar name="Sam Roe" decorative />
        <Avatar name="Alex Sample" photoUrl="/p.jpg" decorative />
      </>,
    );
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    expect(container.querySelector("span")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });

  it("decorative initials are drawn by CSS, not text (label in name)", () => {
    const { container } = render(<Avatar name="Sam Roe" decorative />);
    const span = container.querySelector("span")!;
    expect(span).toHaveAttribute("data-initials", "SR");
    expect(span).toHaveTextContent(/^$/);
  });
});

describe("AvatarStack", () => {
  it("shows up to max avatars and counts the rest", () => {
    const people = ["Sam Roe", "Alex Sample", "Kim Test", "Lee Demo"].map(
      (name, i) => ({ id: `p-${i}`, name }),
    );
    render(<AvatarStack people={people} max={2} />);
    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(screen.getByText("+2")).toBeVisible();
  });

  it("renders nothing for no people", () => {
    const { container } = render(<AvatarStack people={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
