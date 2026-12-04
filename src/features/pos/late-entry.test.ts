import { describe, expect, it } from 'vitest'
import { daysBack, isCashierToday, isLateEntry, NOW, wallTime, whenProblem } from './late-entry'

const tz = 'Asia/Jakarta'
const now = new Date('2026-12-04T03:00:00Z') // Kamis 4 Des, 10:00 WIB

describe('late entries (decision #47)', () => {
  it('turns a business-day wall time into an instant', () => {
    expect(wallTime('2026-12-03', '14:30', tz).toISOString()).toBe('2026-12-03T07:30:00.000Z')
  })

  it('counts business days back', () => {
    expect(daysBack(new Date('2026-12-03T16:59:00Z'), now, tz)).toBe(1) // 23:59 WIB on the 3rd
    expect(daysBack(new Date('2026-12-03T17:00:00Z'), now, tz)).toBe(0) // 00:00 WIB on the 4th
  })

  it('accepts now and the past, refuses the future, confirms far back', () => {
    expect(whenProblem(NOW, now, tz)).toBeNull()
    expect(
      whenProblem({ at: wallTime('2026-12-03', '14:30', tz), confirmed: false }, now, tz),
    ).toBeNull()
    expect(
      whenProblem({ at: wallTime('2026-12-04', '11:00', tz), confirmed: false }, now, tz),
    ).toBe('Waktu tidak boleh di masa depan')
    const far = wallTime('2026-11-30', '09:00', tz)
    expect(whenProblem({ at: far, confirmed: false }, now, tz)).toMatch(/konfirmasi/)
    expect(whenProblem({ at: far, confirmed: true }, now, tz)).toBeNull()
    expect(whenProblem({ at: new Date(Number.NaN), confirmed: false }, now, tz)).toMatch(
      /tidak valid/,
    )
  })

  it('marks rows entered on a later day as late entries', () => {
    const occurredAt = '2026-12-03T07:30:00Z'
    expect(isLateEntry({ occurredAt, receivedAt: '2026-12-04T03:00:00Z' }, tz)).toBe(true)
    expect(
      isLateEntry({ occurredAt, receivedAt: null, enteredAt: '2026-12-04T03:00:00Z' }, tz),
    ).toBe(true)
    expect(isLateEntry({ occurredAt, receivedAt: '2026-12-03T08:00:00Z' }, tz)).toBe(false)
    expect(isLateEntry({ occurredAt, receivedAt: null }, tz)).toBe(false)
  })

  it('shows the cashier what happened or was entered today', () => {
    expect(isCashierToday({ occurredAt: '2026-12-04T01:00:00Z' }, now, tz)).toBe(true)
    expect(
      isCashierToday(
        { occurredAt: '2026-12-03T07:30:00Z', receivedAt: '2026-12-04T02:00:00Z' },
        now,
        tz,
      ),
    ).toBe(true)
    expect(
      isCashierToday(
        { occurredAt: '2026-12-03T07:30:00Z', receivedAt: '2026-12-03T08:00:00Z' },
        now,
        tz,
      ),
    ).toBe(false)
  })
})
