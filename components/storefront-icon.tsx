export function StorefrontIcon({ outlet = false }: { outlet?: boolean }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width="32"
      height="32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 14v14h22V14M2.5 12l3-8h21l3 8a3.4 3.4 0 0 1-6.75 0 3.4 3.4 0 0 1-6.75 0 3.4 3.4 0 0 1-6.75 0 3.4 3.4 0 0 1-6.75 0ZM9.25 12l1.5-8M16 12V4m6.75 8-1.5-8" />
      {outlet ? <path d="M12.5 28v-8h7v8" /> : <path d="M10 22h7" />}
    </svg>
  );
}
