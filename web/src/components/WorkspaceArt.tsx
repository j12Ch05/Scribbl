import { Icon } from './Icon'

export function WorkspaceArt() {
  const now = new Date()
  const first = new Date(now.getFullYear(), now.getMonth(), 1)
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const start = (first.getDay() + 6) % 7
  const count = Math.ceil((start + days) / 7) * 7
  const title = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(now)
  return (
    <div aria-hidden="true" className="relative isolate min-w-0 overflow-hidden rounded-[26px] border border-[#dbe0d1] bg-[#e8ecdf] bg-[radial-gradient(#aeb9a3_0.8px,transparent_0.8px)] [background-size:17px_17px] dark:border-line dark:bg-[#273121] dark:bg-[radial-gradient(#596951_0.8px,transparent_0.8px)]">
      <div className="aspect-[1.12] min-h-[290px] sm:min-h-[410px]">
        <div className="absolute left-[8%] top-[8%] flex items-center gap-2 rounded-full border border-[#d6ddcc] bg-[#f9faf4] px-3 py-1.5 text-xs font-bold tracking-[0.10em] text-olive uppercase dark:border-line dark:bg-[#20271d]"><span className="size-2 rounded-full bg-[#58764b] dark:bg-olive" /> Workspace preview</div>
        <div className="absolute right-[7%] top-[10%] rotate-12 text-[#667f51] dark:text-olive"><Icon name="spark" size={34} /></div>
        <div className="absolute top-[23%] left-[22%] w-[72%] rotate-[6deg] rounded-xl border border-[#d8ddce] bg-[#fffefa] p-3 shadow-[0_12px_27px_#33442a24] sm:p-5 dark:border-[#4b5744] dark:bg-[#22291f]">
          <div className="mb-2 flex items-center justify-between gap-1 border-b border-line pb-2 sm:mb-3 sm:pb-3"><span className="flex items-center gap-2 text-sm font-bold text-ink"><Icon name="calendar" size={17} /> {title}</span><span className="hidden text-sm text-muted min-[400px]:inline">‹ &nbsp; ›</span></div>
          <div className="grid grid-cols-7 place-items-center gap-y-0.5 text-xs sm:gap-y-1.5">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="font-bold text-muted">{d}</span>)}
            {Array.from({ length: count }, (_, i) => {
              const day = i - start + 1
              return <span key={i} className={`grid size-5 place-items-center rounded-md sm:size-6 ${day === now.getDate() ? 'bg-olive font-bold text-white dark:text-[#202a1b]' : day === 8 || day === 21 ? 'bg-[#edf0e5] font-bold text-olive dark:bg-[#323f2d]' : 'text-muted'}`}>{day > 0 && day <= days ? day : ''}</span>
            })}
          </div>
        </div>
        <div className="absolute bottom-[12%] left-[8%] z-10 w-[65%] -rotate-[8deg] rounded-xl border border-[#dfdfd0] bg-[#fffdf3] p-3 shadow-[0_12px_26px_#33442a2b] sm:p-5 dark:border-[#555442] dark:bg-[#2d2d23]">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-olive uppercase"><Icon name="note" size={15} /> My notes</div>
          <div className="font-display text-xl leading-tight font-semibold sm:text-[28px]">The weekly reset</div>
          <div className="mt-2 hidden space-y-1 text-sm text-muted min-[400px]:block">
            <div className="flex items-center gap-2"><span className="grid size-4 place-items-center rounded bg-[#e7ecde] text-olive dark:bg-[#3b4933]"><Icon name="check" size={12} /></span> Clear the inbox</div>
            <div className="flex items-center gap-2"><span className="size-4 rounded border border-[#b3b9a8]" /> Pick three priorities</div>
          </div>
          <div className="mt-3 inline-flex max-w-full items-center gap-1 rounded-md bg-[#e9eddf] px-2 py-1 text-xs font-bold text-olive dark:bg-[#3b4933]"><Icon name="link" size={13} /> Weekly planning</div>
        </div>
        <svg className="absolute right-[7%] bottom-[6%] w-[25%] text-[#677f52] dark:text-olive" viewBox="0 0 112 52" fill="none"><path d="M4 43c21 7 47 4 57-10 12-16-6-26-16-15-12 15 22 26 56-10m-14-2 16-1-2 14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
    </div>
  )
}