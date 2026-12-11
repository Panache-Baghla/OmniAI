import { cn } from "@/lib/utils";

export function OmniLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="OmniAI"
      className={cn("size-7 rounded-full", className)}
    >
      <defs>
        <linearGradient id="omni-orb-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3b82f6" />
          <stop offset="50%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="20" fill="url(#omni-orb-grad)" />
      <path
        d="M20 9.5L22.6 17.4L30.5 20L22.6 22.6L20 30.5L17.4 22.6L9.5 20L17.4 17.4L20 9.5Z"
        fill="white"
        fillOpacity="0.92"
      />
    </svg>
  );
}
