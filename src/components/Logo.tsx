import { SITE } from "@/lib/config";

/** Wordmark: the last word of the brand name is drawn in the accent colour ("City Evening" → City + Evening). */
export function Logo({ className = "" }: { className?: string }) {
  const words = SITE.name.split(" ");
  const last = words.length > 1 ? words.pop() : null;
  return (
    <span className={`inline-flex items-center gap-2 font-extrabold tracking-tight ${className}`}>
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <rect x="2" y="6" width="22" height="20" rx="6" fill="#ff6b3d" />
        <path d="M24 13l6-4v14l-6-4z" fill="#2dd4bf" />
        <circle cx="10" cy="16" r="3" fill="#0c0e16" />
        <circle cx="10" cy="16" r="1.4" fill="#fff" />
      </svg>
      <span>
        {words.join(" ")}
        {last && <> <span className="text-ember">{last}</span></>}
      </span>
    </span>
  );
}
