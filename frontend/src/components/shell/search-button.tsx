"use client";

import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";

import { useShell } from "./shell-context";

/** Phone: the way into search and add-anything (desktop has Ctrl+K and the sidebar). */
export function SearchButton() {
  const { openPalette } = useShell();
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label="Search or add"
      className="text-muted-text lg:hidden"
      onClick={() => openPalette()}
    >
      <Search />
    </Button>
  );
}
