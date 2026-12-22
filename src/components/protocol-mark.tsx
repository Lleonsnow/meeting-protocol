export function ProtocolMark({ size = 44 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      fill="none"
    >
      <path
        fill="#304EC1"
        d="M5 8a6 6 0 0 1 6-6h19l13 13v25a6 6 0 0 1-6 6H11a6 6 0 0 1-6-6z"
      />
      <path fill="#B5C6FF" d="M30 2v9a4 4 0 0 0 4 4h9z" />
      <path
        stroke="white"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14 15h8M14 23h18M14 31h6m5 3 3.5 3.5L36 29"
      />
    </svg>
  );
}
