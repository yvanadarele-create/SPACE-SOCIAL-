/** Echoes the logo: one lit planet, one tilted ring. Drawn flat, so the official glowing artwork stays unique. */
export function Planet({ className = "" }: { className?: string }) {
  const ring = (half: "back" | "front") => (
    <g fill="none" clipPath={`url(#ring-${half})`}>
      <ellipse cx="400" cy="400" rx="330" ry="84" stroke="#5a32bd" strokeWidth="26" />
      <ellipse cx="400" cy="400" rx="352" ry="93" stroke="#df55a6" strokeWidth="5" />
      <ellipse cx="400" cy="400" rx="364" ry="98" stroke="#c9bbf2" strokeWidth="2" />
      <ellipse cx="400" cy="400" rx="380" ry="104" stroke="#d9b45b" strokeWidth="1.5" />
    </g>
  );
  return (
    <svg aria-hidden viewBox="0 0 800 800" className={className}>
      <defs>
        <clipPath id="ring-back"><rect width="800" height="400" /></clipPath>
        <clipPath id="ring-front"><rect y="400" width="800" height="400" /></clipPath>
        <clipPath id="globe"><circle cx="400" cy="400" r="210" /></clipPath>
      </defs>
      <g transform="rotate(-32 400 400)">
        {ring("back")}
        <g clipPath="url(#globe)">
          <rect x="180" y="180" width="440" height="440" fill="#7045d8" />
          <ellipse cx="400" cy="270" rx="230" ry="26" fill="#8159e0" />
          <ellipse cx="380" cy="330" rx="240" ry="16" fill="#8f6be6" />
          <circle cx="490" cy="490" r="235" fill="#4a27a3" />
          <circle cx="545" cy="540" r="235" fill="#2c1a66" />
        </g>
        {ring("front")}
        <circle className="moon" r="9" fill="#d9b45b" />
      </g>
    </svg>
  );
}
