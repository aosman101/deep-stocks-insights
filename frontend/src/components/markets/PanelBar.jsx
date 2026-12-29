/** What a tab shows, with its own controls on the right. Menus opened from it stay above the cards. */
export default function PanelBar({ text, children }) {
  return (
    <div className="relative z-20 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <p className="max-w-xl text-sm leading-relaxed text-parchment-muted">{text}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  )
}
