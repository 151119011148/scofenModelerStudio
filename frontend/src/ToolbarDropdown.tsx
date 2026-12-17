import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export function ToolbarDropdown({ name, label, alignEnd = false, children }: {
  name: string
  label: string
  alignEnd?: boolean
  children: ReactNode
}) {
  const details = useRef<HTMLDetailsElement>(null)
  const trigger = useRef<HTMLElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      const menu = details.current
      if (menu && event.target instanceof Node && !menu.contains(event.target)) menu.open = false
    }
    document.addEventListener('pointerdown', closeOutside, true)
    return () => document.removeEventListener('pointerdown', closeOutside, true)
  }, [open])

  useLayoutEffect(() => {
    const anchor = trigger.current
    const dropdown = panel.current
    const canvas = anchor?.closest('.canvas')
    const toolbar = anchor?.closest('[role="toolbar"]')
    if (!open || !canvas || !toolbar || !anchor || !dropdown) return

    const fit = () => {
      const bounds = canvas.getBoundingClientRect()
      const rect = anchor.getBoundingClientRect()
      const inset = 6
      const availableWidth = Math.max(0, bounds.width - 2 * inset)
      dropdown.style.setProperty('--toolbar-menu-width', availableWidth + 'px')
      dropdown.style.maxHeight = Math.max(0, Math.min(380, window.innerHeight * .45, bounds.bottom - rect.bottom - 10)) + 'px'
      const width = dropdown.offsetWidth
      const start = alignEnd ? rect.right - width : rect.left
      const fittedStart = Math.max(bounds.left + inset, Math.min(start, bounds.right - inset - width))
      dropdown.style.translate = (fittedStart - start) + 'px 0'
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(canvas)
    observer.observe(toolbar)
    return () => observer.disconnect()
  }, [open, alignEnd])

  const close = () => {
    if (details.current) details.current.open = false
    trigger.current?.focus({ preventScroll: true })
  }

  return (
    <details className="toolbar-dropdown" ref={details} data-toolbar-menu={name}
      onToggle={event => setOpen(event.currentTarget.open)}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return
        event.preventDefault()
        event.stopPropagation()
        close()
      }}>
      <summary ref={trigger}>{label}</summary>
      <div ref={panel} className={alignEnd ? 'toolbar-dropdown-panel align-end' : 'toolbar-dropdown-panel'}
        onClick={event => {
          if (event.target instanceof Element && event.target.closest('button:not(:disabled)')) close()
        }}>
        {children}
      </div>
    </details>
  )
}
