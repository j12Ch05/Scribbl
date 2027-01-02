const paths = {
  logo: 'M4 17.5c3-7 6.5-11.5 8.5-11.5 2.8 0-1.3 9.6.5 9.6 1.4 0 3.5-5.4 5-5.4 1.1 0 .4 3.6 2 3.6M5 20h13',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  back: 'M20 12H5m6-6-6 6 6 6',
  note: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6',
  calendar: 'M4 6h16v15H4zM8 3v6m8-6v6M4 11h16m-12 4h2m4 0h2',
  link: 'M10 13a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-2 2m3 4a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l2-2',
  spark: 'M12 2c0 7-3 10-10 10 7 0 10 3 10 10 0-7 3-10 10-10-7 0-10-3-10-10Z',
  check: 'm5 12 4 4L19 6',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4m-4 4v2',
  alert: 'M12 3 2 20h20L12 3Zm0 6v4m0 3v.5',
  device: 'M3 4h18v12H3zm5 16h8m-4-4v4',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  down: 'm6 9 6 6 6-6',
  moon: 'M20.9 13.3A9 9 0 0 1 10.7 3.1a9 9 0 1 0 10.2 10.2Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
}
export type IconName = keyof typeof paths

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d={paths[name]} />
    </svg>
  )
}