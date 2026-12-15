// Inline SVG icons (no icon package): 1.5px strokes, thin but clear, in the style of Howdy's Phosphor icons.
// All are decorative: buttons carry aria-labels.
type P = { className?: string };
const base = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const MicIcon = ({ className }: P) => (
  <svg {...base} className={className}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></svg>
);
export const MicOffIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 4l16 16M9 9v2a3 3 0 0 0 4.8 2.4M15 10.5V6a3 3 0 0 0-5.6-1.5M18.5 11a6.5 6.5 0 0 1-.9 3.3M5.5 11a6.5 6.5 0 0 0 10.3 5.3M12 17.5V21" /></svg>
);
export const CamIcon = ({ className }: P) => (
  <svg {...base} className={className}><rect x="2.75" y="6.5" width="13" height="11" rx="2.5" /><path d="M15.75 10.5l5.5-3v9l-5.5-3" /></svg>
);
export const CamOffIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 4l16 16M15.75 15.5v-.5M15.75 10.5l5.5-3v9l-2.2-1.2M10 6.5h3.25a2.5 2.5 0 0 1 2.5 2.5v1.5M6 6.6A2.5 2.5 0 0 0 2.75 9v6a2.5 2.5 0 0 0 2.5 2.5h8a2.5 2.5 0 0 0 2-1" /></svg>
);
export const ScreenIcon = ({ className }: P) => (
  <svg {...base} className={className}><rect x="2.75" y="4" width="18.5" height="12.5" rx="2" /><path d="M8.5 20h7M12 16.5V20M9.5 10.5L12 8l2.5 2.5M12 8v5" /></svg>
);
export const LinkIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg>
);
export const ExpandIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4.5 9V4.5H9M19.5 9V4.5H15M4.5 15v4.5H9M19.5 15v4.5H15" /></svg>
);
export const LeaveIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M3.2 14.6c4.8-4.8 12.8-4.8 17.6 0l-2.3 2.3-3.2-1.3v-2.7a9.5 9.5 0 0 0-6.6 0v2.7l-3.2 1.3z" /></svg>
);
export const UsersIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="9" cy="8.5" r="3.25" /><path d="M3 19.5a6 6 0 0 1 12 0M15.5 5.4a3.25 3.25 0 0 1 0 6.2M17.5 13.9a6 6 0 0 1 3.5 5.6" /></svg>
);
export const MoreIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="5.5" cy="12" r="0.9" fill="currentColor" /><circle cx="12" cy="12" r="0.9" fill="currentColor" /><circle cx="18.5" cy="12" r="0.9" fill="currentColor" /></svg>
);
export const ArrowIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const CheckIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
/** A door ajar: the waiting room. */
export const DoorIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M5 20.5h14M7 20.5V4.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 12.5h.01" /></svg>
);
/** A camera with a turning arrow: front ↔ back. */
export const FlipIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M3.5 8.5a2 2 0 0 1 2-2h2l1.5-2h6l1.5 2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM9 13a3 3 0 0 1 5.2-2M15 12.5a3 3 0 0 1-5.2 2M14.5 9.5V11h-1.5M9.5 16v-1.5H11" /></svg>
);
/** Two arrows chasing: a fresh link. */
export const RefreshIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1M17.5 3.5v3.4h-3.4M6.5 20.5v-3.4h3.4" /></svg>
);
export const PowerIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M12 3.5v8M7 6.3a7.5 7.5 0 1 0 10 0" /></svg>
);
export const NoAccountIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20a7 7 0 0 1 10.5-6M4 4l16 16" /></svg>
);
export const NoRecordIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3" /><path d="M6 6l12 12" /></svg>
);
export const SparkleIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M11 4l1.8 4.7 4.7 1.8-4.7 1.8L11 17l-1.8-4.7-4.7-1.8 4.7-1.8z" /><path d="M18.5 15v5M16 17.5h5" /></svg>
);
export const ClockIcon = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>
);

/** Howdy's three sparks (from the logo): shown beside whoever is speaking. */
export const Sparks = ({ className }: P) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden className={`sparks ${className ?? ""}`}>
    <path d="M7 11.5L5.5 3" />
    <path d="M12.5 12.5l5-6.5" />
    <path d="M15 18l6.5-3.5" />
  </svg>
);
