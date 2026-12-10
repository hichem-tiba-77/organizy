import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DesignSystem } from "./design-system";

export const metadata: Metadata = { title: "Design system" };

// Dev-only reference page: every token and component, light and dark side by side.
export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DesignSystem />;
}
