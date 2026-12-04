import { businessDayKey, startOfBusinessDayKey } from '@/lib/datetime'

// Decision #47: late entries ("transaksi susulan"). The cashier may give a sale or a
// drawer expense an earlier date and time; by default it is "now". There is no hard
// limit backwards, only a future time is refused, and more than a few days back asks for
// an extra confirmation.

/** Clock slack for "not in the future" (the device clock is the reference). */
export const FUTURE_SLACK_MS = 60_000
/** More days back than this needs an explicit "the date is right" from the cashier. */
export const LATE_CONFIRM_DAYS = 3

/** What the cashier picked: `at === null` means "now". */
export interface WhenValue {
  at: Date | null
  confirmed: boolean
}

export const NOW: WhenValue = { at: null, confirmed: false }

const dayNumber = (dayKey: string) => {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/** Whole business days from `at` to `now` (0 = same day, 1 = yesterday). */
export function daysBack(at: Date, now: Date, timeZone: string): number {
  return dayNumber(businessDayKey(now, timeZone)) - dayNumber(businessDayKey(at, timeZone))
}

/** The instant of wall-clock `HH:MM` on business day `dayKey` (Indonesia has no DST). */
export function wallTime(dayKey: string, hhmm: string, timeZone: string): Date {
  const [h, m] = hhmm.split(':').map(Number) as [number, number]
  return new Date(startOfBusinessDayKey(dayKey, timeZone).getTime() + (h * 60 + m) * 60_000)
}

/** Why the picked time cannot be saved, or null when it can. */
export function whenProblem(when: WhenValue, now: Date, timeZone: string): string | null {
  if (!when.at) return null
  if (Number.isNaN(when.at.getTime())) return 'Tanggal atau jam tidak valid'
  if (when.at.getTime() > now.getTime() + FUTURE_SLACK_MS) {
    return 'Waktu tidak boleh di masa depan'
  }
  if (daysBack(when.at, now, timeZone) > LATE_CONFIRM_DAYS && !when.confirmed) {
    return `Lebih dari ${LATE_CONFIRM_DAYS} hari lalu: centang konfirmasi tanggal`
  }
  return null
}

interface Timed {
  occurredAt: string
  receivedAt?: string | null
  /** Device time of entry, kept on the outbox copy until the server's receivedAt exists. */
  enteredAt?: string | null
}

/** When the record was typed in: server arrival, else the device's own entry time. */
export const enteredAtOf = (row: Timed): string | null => row.receivedAt ?? row.enteredAt ?? null

/** Entered on a later business day than it happened. */
export function isLateEntry(row: Timed, timeZone: string): boolean {
  const entered = enteredAtOf(row)
  if (!entered) return false
  return (
    businessDayKey(new Date(entered), timeZone) !==
    businessDayKey(new Date(row.occurredAt), timeZone)
  )
}

/**
 * The cashier's "today" (decisions #11, #18, #47): happened today, or entered today. The
 * server applies the same rule to reading, voiding and correcting.
 */
export function isCashierToday(row: Timed, now: Date, timeZone: string): boolean {
  const today = businessDayKey(now, timeZone)
  if (businessDayKey(new Date(row.occurredAt), timeZone) === today) return true
  const entered = enteredAtOf(row)
  return entered !== null && businessDayKey(new Date(entered), timeZone) === today
}
