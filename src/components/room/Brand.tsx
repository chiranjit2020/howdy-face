export function Brand() {
  return (
    <div className="flex items-center gap-2 font-bold text-lg tracking-tight">
      <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand text-white">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
        </svg>
      </span>
      Howdy Face
    </div>
  );
}
