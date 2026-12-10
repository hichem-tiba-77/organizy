import {
  CalendarCheck,
  House,
  Lightbulb,
  Shapes,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

export const NAV = {
  home: { href: "/", label: "Home", icon: House },
  today: { href: "/today", label: "Today", icon: CalendarCheck },
  ideas: { href: "/ideas", label: "Ideas", icon: Lightbulb },
  people: { href: "/people", label: "People", icon: Users },
  spaces: { href: "/spaces", label: "Spaces", icon: Shapes },
} satisfies Record<string, NavItem>;

/** Active for the exact path, or any sub-path (/people/123 -> People). */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
