type Props = {
  className?: string;
};

/**
 * A minimal keel: a sharp triangular fin with a centre seam. Uses currentColor
 * so it inherits the accent in the header and any other placement.
 */
export function KeelMark({ className }: Props) {
  return (
    <svg
      className={className}
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 5h20L14 25 4 5Z" />
      <path d="M14 5v12" />
    </svg>
  );
}
