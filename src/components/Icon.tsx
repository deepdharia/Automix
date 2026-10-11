export function Icon({
  name,
}: {
  name:
    | 'plus'
    | 'next'
    | 'previous'
    | 'shuffle'
    | 'volume'
    | 'close'
    | 'up'
    | 'down'
    | 'wave'
    | 'arrow';
}) {
  const paths = {
    plus: 'M12 5v14M5 12h14',
    next: 'm7 5 10 7-10 7V5Z M19 5v14',
    previous: 'm17 5-10 7 10 7V5Z M5 5v14',
    shuffle:
      'M4 7h3c5 0 5 10 10 10h3m-4-4 4 4-4 4M4 17h3c2 0 3-2 4-4m3-4c1-1 2-2 3-2h3m-4-4 4 4-4 4',
    volume: 'M4 9v6h4l5 4V5L8 9H4Z M17 8c3 2 3 6 0 8',
    close: 'm6 6 12 12M6 18 18 6',
    up: 'm6 14 6-6 6 6',
    down: 'm6 10 6 6 6-6',
    wave: 'M4 9v6M8 5v14M12 8v8M16 3v18M20 9v6',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
  };
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
