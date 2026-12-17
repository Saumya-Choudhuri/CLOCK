import React from "react";

interface ZonedLogoProps {
  className?: string;
  size?: number;
  monochrome?: boolean;
  accentColor?: string;
}

/**
 * Zoned Geometric "Z" + Focus Ring Brand Mark.
 * Continuous single-ribbon interlocking Z-ring with 180° rotational symmetry,
 * backed by a subtle circular horological focus track.
 */
export function ZonedLogo({
  className = "",
  size = 21,
  monochrome = false,
  accentColor = "var(--apple-blue, #0071e3)",
}: ZonedLogoProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9.6"
        stroke={monochrome ? "currentColor" : accentColor}
        strokeOpacity={monochrome ? 0.25 : 0.28}
        strokeWidth="2.15"
      />
      <path
        d="M18.79 18.79A9.6 9.6 0 0 1 3.57 7.4H15.35L8.65 16.6H20.43A9.6 9.6 0 0 0 5.21 5.21"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
