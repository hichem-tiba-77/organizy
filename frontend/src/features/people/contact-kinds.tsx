import {
  Globe,
  Handshake,
  Mail,
  MessageSquare,
  Music2,
  Phone,
  PhoneCall,
  Send,
  StickyNote,
} from "lucide-react";

import {
  FacebookIcon,
  InstagramIcon,
  LinkedinIcon,
} from "@/components/brand-icons";
import type { LogKind } from "@/lib/api";

import type { ContactKind } from "./logic";

export type IconType = React.ComponentType<{
  className?: string;
  "aria-hidden"?: boolean;
}>;

/** How each kind of contact is labelled, typed and drawn (decision 33). */
export const CONTACT_META: Record<
  ContactKind,
  {
    label: string;
    icon: IconType;
    placeholder: string;
    type: "email" | "tel" | "url" | "text";
  }
> = {
  phone: { label: "Phone", icon: Phone, placeholder: "Phone", type: "tel" },
  email: {
    label: "Email",
    icon: Mail,
    placeholder: "name@example.com",
    type: "email",
  },
  instagram: {
    label: "Instagram",
    icon: InstagramIcon,
    placeholder: "@username or link",
    type: "text",
  },
  linkedin: {
    label: "LinkedIn",
    icon: LinkedinIcon,
    placeholder: "Profile link or name",
    type: "text",
  },
  facebook: {
    label: "Facebook",
    icon: FacebookIcon,
    placeholder: "Profile link or username",
    type: "text",
  },
  tiktok: {
    label: "TikTok",
    icon: Music2,
    placeholder: "@username or link",
    type: "text",
  },
  telegram: {
    label: "Telegram",
    icon: Send,
    placeholder: "@username or t.me link",
    type: "text",
  },
  website: {
    label: "Website",
    icon: Globe,
    placeholder: "example.com",
    type: "url",
  },
};

/** The contact-log kinds, in the order the composer offers them (decision 36). */
export const LOG_META: { kind: LogKind; label: string; icon: IconType }[] = [
  { kind: "call", label: "Call", icon: PhoneCall },
  { kind: "meeting", label: "Meeting", icon: Handshake },
  { kind: "message", label: "Message", icon: MessageSquare },
  { kind: "other", label: "Other", icon: StickyNote },
];

export const logMeta = (kind: LogKind) =>
  LOG_META.find((m) => m.kind === kind) ?? LOG_META[3];
