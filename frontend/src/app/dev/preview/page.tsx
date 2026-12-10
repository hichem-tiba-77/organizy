import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PhoneFrames } from "./phone-frames";

export const metadata: Metadata = { title: "Device preview · Organizy" };

// Dev-only tool: production builds answer 404.
export default function DevPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PhoneFrames />;
}
