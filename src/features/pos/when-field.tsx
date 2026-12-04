import { CalendarClockIcon, HistoryIcon, RotateCcwIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { businessDayKey, formatLongDate, formatShortDate, formatTime } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import {
  daysBack,
  isLateEntry,
  LATE_CONFIRM_DAYS,
  NOW,
  wallTime,
  whenProblem,
  type WhenValue,
} from './late-entry'

/**
 * Decision #47: when the sale or expense happened. "Sekarang" by default; "Ubah" opens a
 * date and time for a late entry ("transaksi susulan").
 */
export function WhenField({
  value,
  onChange,
  timeZone,
  label = 'Waktu',
}: {
  value: WhenValue
  onChange: (value: WhenValue) => void
  timeZone: string
  label?: string
}) {
  const now = new Date()
  if (!value.at) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed px-3 py-2 text-sm">
        <span className="text-muted-foreground">
          {label}: <span className="font-medium text-foreground">Sekarang</span>
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-9"
          onClick={() =>
            onChange({
              at: new Date(Math.floor(now.getTime() / 60_000) * 60_000),
              confirmed: false,
            })
          }
        >
          <CalendarClockIcon />
          Ubah
        </Button>
      </div>
    )
  }

  const at = value.at
  const valid = !Number.isNaN(at.getTime())
  const dayKey = valid ? businessDayKey(at, timeZone) : ''
  const hhmm = valid ? formatTime(at, timeZone).replace('.', ':') : ''
  const back = valid ? daysBack(at, now, timeZone) : 0
  const problem = whenProblem(value, now, timeZone)
  const set = (nextDay: string, nextTime: string) =>
    onChange({
      at: nextDay && nextTime ? wallTime(nextDay, nextTime, timeZone) : new Date(Number.NaN),
      confirmed: value.confirmed,
    })

  return (
    <div className="grid gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-50">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-medium">
          <HistoryIcon className="size-4" aria-hidden />
          Transaksi susulan
        </p>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-amber-950 hover:bg-amber-100 dark:text-amber-50 dark:hover:bg-amber-900"
          onClick={() => onChange(NOW)}
        >
          <RotateCcwIcon />
          Kembali ke sekarang
        </Button>
      </div>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          type="date"
          aria-label="Tanggal"
          className="h-11 bg-background text-foreground"
          value={dayKey}
          max={businessDayKey(now, timeZone)}
          onChange={(event) => set(event.target.value, hhmm)}
        />
        <Input
          type="time"
          aria-label="Jam"
          className="h-11 w-28 bg-background text-foreground"
          value={hhmm}
          onChange={(event) => set(dayKey, event.target.value)}
        />
      </div>
      {valid && (
        <p className="text-xs">
          Dicatat untuk <span className="font-semibold">{formatLongDate(at, timeZone)}</span> pukul{' '}
          {formatTime(at, timeZone)}
          {back > 0 && ` (${back} hari lalu)`}. Nomor nota tetap memakai tanggal hari ini.
        </p>
      )}
      {back > LATE_CONFIRM_DAYS && (
        <label className="flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            className="size-4 accent-amber-600"
            checked={value.confirmed}
            onChange={(event) => onChange({ at, confirmed: event.target.checked })}
          />
          Saya yakin tanggalnya benar
        </label>
      )}
      {problem && !problem.startsWith('Lebih dari') && (
        <p className="text-xs font-medium text-destructive" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}

/** "Susulan · 3 Des": entered on a later day than it happened. */
export function LateBadge({
  row,
  timeZone,
  className,
}: {
  row: { occurredAt: string; receivedAt?: string | null; enteredAt?: string | null }
  timeZone: string
  className?: string
}) {
  if (!isLateEntry(row, timeZone)) return null
  return (
    <Badge
      variant="outline"
      className={cn(
        'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100',
        className,
      )}
    >
      Susulan · {formatShortDate(new Date(row.occurredAt), timeZone)}
    </Badge>
  )
}
