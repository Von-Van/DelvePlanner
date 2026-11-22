/** The sidebar's line icons, drawn as in the design: 18px, 1.7px strokes in the text colour. */
export type RailIconName =
  "assistant" | "tasks" | "planner" | "check" | "settings";

export function RailIcon({ name }: { name: RailIconName }) {
  return (
    <svg
      className="rail-icon"
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "assistant" && (
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
      )}
      {name === "tasks" && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="3" />
          <path d="M8 12l2.5 2.5L16 9" />
        </>
      )}
      {name === "planner" && (
        <>
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </>
      )}
      {name === "check" && (
        <>
          <path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3" />
          <path d="M7 15h10" />
        </>
      )}
      {name === "settings" && (
        <>
          <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
          <circle cx="16" cy="6" r="2" />
          <circle cx="10" cy="12" r="2" />
          <circle cx="18" cy="18" r="2" />
        </>
      )}
    </svg>
  );
}
