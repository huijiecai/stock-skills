import { useCallback, useEffect, useRef, useState } from 'react'

/** Follow content only while the reader is at the floor; never yank a reader who scrolled up. */
export function useStickToBottom<T extends HTMLElement>(dep: unknown) {
  const ref = useRef<T | null>(null)
  const [following, setFollowing] = useState(true)
  const onScroll = useCallback(() => {
    const el = ref.current
    if (!el) return
    setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 48)
  }, [])
  useEffect(() => {
    const el = ref.current
    if (!el || !following) return
    el.scrollTop = el.scrollHeight
    const frame = requestAnimationFrame(() => {
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight
      if (distance < 48) setFollowing(true)
    })
    return () => cancelAnimationFrame(frame)
  }, [dep, following])
  const reset = useCallback(() => {
    setFollowing(true)
    const el = ref.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])
  const toBottom = useCallback(() => {
    setFollowing(true)
    const el = ref.current
    if (el && typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [])
  return { ref, following, onScroll, reset, toBottom }
}
