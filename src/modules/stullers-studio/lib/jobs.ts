/**
 * The assistant hands a prepared job to a section (animation, mockup, separations) through a window event.
 * The section loads the files and settings itself, opens and scrolls into view. Peter checks the preview and exports.
 */

export interface AnimJob { target: 'animacia-svg' | 'animacia-psd'; file: File; format?: string; seconds?: number; inSec?: number; stagger?: number; bg?: string; fit?: 'contain' | 'cover'; preset?: string }
export interface MockupJob { target: 'mockupy'; photo?: File; art?: File; format?: string; x?: number; y?: number; size?: number; rot?: number; blend?: boolean; opacity?: number }
export interface SepJob { target: 'separacie'; file: File; mode?: 'auto' | 'pantone'; count?: number; underbase?: boolean; paper?: string }
export type Job = AnimJob | MockupJob | SepJob

const EVENT = 'stullers-studio-job'

export function sendJob(job: Job) {
  openSection(job.target === 'separacie' ? 'tlac' : job.target)
  // Give a just-opened section a moment to mount its listener.
  setTimeout(() => window.dispatchEvent(new CustomEvent<Job>(EVENT, { detail: job })), 50)
}

export function onJob<T extends Job>(target: T['target'], fn: (job: T) => void) {
  const h = (e: Event) => {
    const job = (e as CustomEvent<Job>).detail
    if (job.target === target) fn(job as T)
  }
  window.addEventListener(EVENT, h)
  return () => window.removeEventListener(EVENT, h)
}

/** Sections have ids "ss-<id>" (see App.tsx). */
export function openSection(id: string) {
  const el = document.getElementById(`ss-${id}`) as HTMLDetailsElement | null
  if (!el) return
  el.open = true
  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
}

export const clamp = (v: number | undefined, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback
