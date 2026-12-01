import { personLabel, type Person } from "@/lib/scoring";
import { cn } from "@/lib/utils";

/** Rose for the first person, teal for the second. */
export const PERSON_COLORS = ["#e11d48", "#0f766e"];

/** A person's initial in their colour, so their numbers can be told apart at a glance. */
export function PersonBadge({
  person,
  index,
  className,
}: {
  person: Person;
  index: number;
  className?: string;
}) {
  const label = personLabel(person, index);
  return (
    <span
      title={label}
      aria-hidden
      className={cn(
        "inline-grid size-4 shrink-0 place-items-center rounded-full text-[9px] leading-none font-bold text-white uppercase",
        className,
      )}
      style={{ background: PERSON_COLORS[index] }}
    >
      {(person.name.trim() || "AB"[index] || "?").charAt(0)}
    </span>
  );
}
