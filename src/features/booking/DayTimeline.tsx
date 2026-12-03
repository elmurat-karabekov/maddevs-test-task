import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import { alpha, keyframes } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import { useEffect, useMemo, useRef } from 'react';
import {
  getStartOptions,
  isReadOnly,
  SLOT_STEP,
  START_SLOTS,
  toMinutes,
  toTime,
  WORKDAY_END,
  WORKDAY_START,
  type Booking,
  type DateString,
  type Now,
} from '../../domain/booking';
import { describeBooking, formatDateLong } from './format';

const ROW = 40; // px per 30-minute slot (≥ 40px: comfortable touch target)
const LABEL_WIDTH = 52;
const GAP = 2;

const pulse = keyframes`
  0%, 100% { box-shadow: 0 0 0 0 rgba(237, 108, 2, 0.6); }
  50% { box-shadow: 0 0 0 6px rgba(237, 108, 2, 0); }
`;

const top = (minutes: number) => ((minutes - WORKDAY_START) / SLOT_STEP) * ROW;

interface DayTimelineProps {
  date: DateString;
  bookings: readonly Booking[];
  now: Now;
  /** Booking open in the form. */
  editingId?: string;
  /** Booking to draw attention to (e.g. the one that caused a 409). */
  highlightId?: string;
  /** Move keyboard focus to this booking once it is rendered (after save). A new object = a new request. */
  focusRequest?: { id: string };
  onSelectSlot: (start: string) => void;
  onSelectBooking: (booking: Booking) => void;
}

type Item =
  | { kind: 'booking'; minutes: number; booking: Booking; readOnly: boolean }
  | { kind: 'slot'; minutes: number; start: string; end: string; past: boolean };

/**
 * The working day as a vertical axis: bookings are positioned blocks, free 30-minute
 * slots are buttons. DOM order is chronological, so Tab moves through the day in order.
 */
export function DayTimeline({
  date,
  bookings,
  now,
  editingId,
  highlightId,
  focusRequest,
  onSelectSlot,
  onSelectBooking,
}: DayTimelineProps) {
  const items = useMemo<Item[]>(() => {
    const slots = getStartOptions({ date, bookings, now })
      .filter((option) => option.reason !== 'Занято')
      .map((option): Item => ({
        kind: 'slot',
        minutes: option.minutes,
        start: option.value,
        end: toTime(option.minutes + SLOT_STEP),
        past: option.disabled,
      }));
    const blocks = bookings.map((booking): Item => ({
      kind: 'booking',
      minutes: toMinutes(booking.start),
      booking,
      readOnly: isReadOnly(booking, now),
    }));
    return [...slots, ...blocks].sort((a, b) => a.minutes - b.minutes);
  }, [date, bookings, now]);

  // Move focus to a freshly saved booking, once.
  const blockRefs = useRef(new Map<string, HTMLElement>());
  const handledRequest = useRef<{ id: string } | undefined>(undefined);
  useEffect(() => {
    if (!focusRequest || handledRequest.current === focusRequest) return;
    const element = blockRefs.current.get(focusRequest.id);
    if (element) {
      element.focus();
      handledRequest.current = focusRequest;
    }
  }, [focusRequest, bookings]);

  const showNowLine =
    date === now.date && now.minutes >= WORKDAY_START && now.minutes <= WORKDAY_END;

  return (
    <Box sx={{ position: 'relative', height: START_SLOTS.length * ROW, mt: 1 }}>
      {/* Hour grid and labels: decorative, the items carry their own labels. */}
      <Box aria-hidden sx={{ position: 'absolute', inset: 0 }}>
        {START_SLOTS.map((minutes) => (
          <Box
            key={minutes}
            sx={{
              position: 'absolute',
              top: top(minutes),
              left: 0,
              right: 0,
              height: ROW,
              borderTop: 1,
              borderColor: minutes % 60 === 0 ? 'divider' : 'transparent',
              borderTopStyle: 'solid',
            }}
          >
            {minutes % 60 === 0 && (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ position: 'absolute', top: -9, left: 0, bgcolor: 'background.paper', pr: 1 }}
              >
                {toTime(minutes)}
              </Typography>
            )}
          </Box>
        ))}
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ position: 'absolute', bottom: -9, left: 0, bgcolor: 'background.paper', pr: 1 }}
        >
          {toTime(WORKDAY_END)}
        </Typography>
      </Box>

      <Box
        component="ul"
        aria-label={`Расписание на ${formatDateLong(date)}`}
        sx={{ listStyle: 'none', m: 0, p: 0 }}
      >
        {items.map((item) => {
          const position = {
            position: 'absolute',
            left: LABEL_WIDTH,
            right: 0,
            top: top(item.minutes) + GAP / 2,
          } as const;

          if (item.kind === 'slot') {
            return (
              <Box
                component="li"
                key={`slot-${item.start}`}
                // A past free slot carries no information for assistive tech.
                aria-hidden={item.past || undefined}
                sx={{ ...position, height: ROW - GAP }}
              >
                {item.past ? (
                  <Box
                    sx={{
                      height: '100%',
                      px: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      bgcolor: 'action.disabledBackground',
                      borderRadius: 1,
                      opacity: 0.5,
                    }}
                  />
                ) : (
                  <ButtonBase
                    onClick={() => onSelectSlot(item.start)}
                    aria-label={`Свободно ${item.start}–${item.end}. Создать бронь`}
                    sx={(theme) => ({
                      width: '100%',
                      height: '100%',
                      justifyContent: 'flex-start',
                      px: 1.5,
                      borderRadius: 1,
                      border: `1px dashed ${theme.palette.divider}`,
                      color: 'text.secondary',
                      fontSize: 13,
                      '& .hint': { opacity: 0 },
                      '&:hover, &.Mui-focusVisible': {
                        bgcolor: alpha(theme.palette.primary.main, 0.06),
                        borderColor: 'primary.main',
                        color: 'primary.main',
                        '& .hint': { opacity: 1 },
                      },
                      '&.Mui-focusVisible': { outline: `2px solid ${theme.palette.primary.main}` },
                    })}
                  >
                    <span className="hint">+ {item.start}</span>
                  </ButtonBase>
                )}
              </Box>
            );
          }

          const { booking, readOnly } = item;
          const height =
            ((toMinutes(booking.end) - toMinutes(booking.start)) / SLOT_STEP) * ROW - GAP;
          const compact = height < ROW * 1.5;
          const editing = booking.id === editingId;
          const highlighted = booking.id === highlightId;
          const label = `${describeBooking(booking)}${readOnly ? '. Только просмотр' : '. Изменить'}`;

          return (
            <Box component="li" key={booking.id} sx={{ ...position, height, zIndex: 1 }}>
              <ButtonBase
                ref={(element: HTMLElement | null) => {
                  if (element) blockRefs.current.set(booking.id, element);
                  else blockRefs.current.delete(booking.id);
                }}
                disabled={readOnly}
                onClick={() => onSelectBooking(booking)}
                aria-label={label}
                aria-current={editing ? 'true' : undefined}
                sx={(theme) => {
                  const color = highlighted
                    ? theme.palette.warning.main
                    : readOnly
                      ? theme.palette.grey[500]
                      : theme.palette.primary.main;
                  return {
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: compact ? 'row' : 'column',
                    alignItems: compact ? 'center' : 'flex-start',
                    justifyContent: 'flex-start',
                    gap: compact ? 1 : 0.25,
                    px: 1.5,
                    py: compact ? 0 : 0.75,
                    textAlign: 'left',
                    overflow: 'hidden',
                    borderRadius: 1,
                    borderLeft: `4px solid ${color}`,
                    bgcolor: alpha(color, readOnly ? 0.1 : 0.14),
                    color: readOnly ? 'text.secondary' : 'text.primary',
                    outline: editing ? `2px solid ${theme.palette.primary.dark}` : 'none',
                    outlineOffset: 1,
                    animation: highlighted ? `${pulse} 1s ease-in-out 3` : 'none',
                    '&:hover': { bgcolor: alpha(color, 0.22) },
                    '&.Mui-focusVisible': { outline: `2px solid ${theme.palette.primary.dark}` },
                    '&.Mui-disabled': { pointerEvents: 'none' },
                  };
                }}
              >
                <Typography variant="body2" noWrap component="span" sx={{ fontWeight: 600 }}>
                  {booking.start}–{booking.end}
                </Typography>
                <Typography variant="body2" noWrap component="span" sx={{ minWidth: 0 }}>
                  {booking.title ?? 'Без названия'}
                </Typography>
              </ButtonBase>
            </Box>
          );
        })}
      </Box>

      {showNowLine && (
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            left: LABEL_WIDTH - 6,
            right: 0,
            top: top(now.minutes),
            height: 2,
            bgcolor: 'error.main',
            zIndex: 2,
            pointerEvents: 'none',
            '&::before': {
              content: '""',
              position: 'absolute',
              left: 0,
              top: -4,
              width: 10,
              height: 10,
              borderRadius: '50%',
              bgcolor: 'error.main',
            },
          }}
        />
      )}
    </Box>
  );
}
