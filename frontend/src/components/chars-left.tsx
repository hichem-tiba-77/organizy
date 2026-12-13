"use client";

/** Near a field's limit: "3 characters left", then "60 characters at most". */
export function charsLeftLabel(length: number, max: number): string | null {
  const left = max - length;
  if (left > 10) return null;
  if (left <= 0) return `${max} characters at most`;
  return `${left} ${left === 1 ? "character" : "characters"} left`;
}

/** A quiet hint under a text field with a hard limit (the field stops typing at max). */
export function CharsLeft({
  value,
  max,
  id,
}: {
  value: string;
  max: number;
  id?: string;
}) {
  const label = charsLeftLabel(value.length, max);
  return (
    <p
      id={id}
      aria-live="polite"
      className="min-h-4 text-micro text-muted-text"
    >
      {label}
    </p>
  );
}
