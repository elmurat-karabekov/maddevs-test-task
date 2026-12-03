import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { useBookings } from '../../api/queries';
import { useNotify } from '../../app/snackbar/SnackbarContext';
import {
  getStartOptions,
  isPastDate,
  isReadOnly,
  MAX_DURATION,
  MIN_DURATION,
  pickEnd,
  toTime,
  WORKDAY_END,
  WORKDAY_START,
  type Booking,
  type DateString,
  type TimeString,
} from '../../domain/booking';
import { BookingForm } from './BookingForm';
import { DayTimeline } from './DayTimeline';
import { addDays, formatDateLong } from './format';
import { EmptyState } from './states/EmptyState';
import { ErrorState } from './states/ErrorState';
import { TimelineSkeleton } from './states/TimelineSkeleton';
import { useNow } from './useNow';
import { useSelectedDate } from './useSelectedDate';

/** What the form shows. `key` remounts (resets) the form on every user selection. */
type Editor =
  | {
      mode: 'create';
      key: number;
      prefill?: { start: TimeString; end: TimeString };
      focus: boolean;
    }
  | { mode: 'edit'; key: number; booking: Booking; focus: boolean };

const EMPTY: readonly Booking[] = [];
const HIGHLIGHT_MS = 5000;

export function BookingPage() {
  const now = useNow();
  const notify = useNotify();
  const [date, setDate] = useSelectedDate(now.date);
  const query = useBookings(date);
  const bookings = query.data ?? EMPTY;
  const pastDate = isPastDate(date, now);

  const [editor, setEditor] = useState<Editor>({ mode: 'create', key: 0, focus: false });
  const [highlightId, setHighlightId] = useState<string>();
  const [focusRequest, setFocusRequest] = useState<{ id: string }>();
  const [goneMessage, setGoneMessage] = useState<string>();

  const openCreate = (prefill?: { start: TimeString; end: TimeString }, focus = true) =>
    setEditor((prev) => ({
      mode: 'create',
      key: prev.key + 1,
      focus,
      ...(prefill && { prefill }),
    }));
  const openEdit = (booking: Booking) => {
    setGoneMessage(undefined);
    setEditor((prev) => ({ mode: 'edit', key: prev.key + 1, booking, focus: true }));
  };

  const changeDate = (next: DateString) => {
    setDate(next);
    setHighlightId(undefined);
    setGoneMessage(undefined);
    openCreate(undefined, false);
  };

  // The conflicting booking stays highlighted for a few seconds.
  useEffect(() => {
    if (!highlightId) return;
    const timer = setTimeout(() => setHighlightId(undefined), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const ctx = useMemo(() => ({ date, bookings, now }), [date, bookings, now]);
  const firstFreeStart = useMemo(() => getStartOptions(ctx).find((o) => !o.disabled)?.value, [ctx]);

  const selectSlot = (start: TimeString) => {
    setGoneMessage(undefined);
    openCreate({ start, end: pickEnd(start, '', ctx) });
  };

  // An edited booking that started meanwhile (the clock moved) can't be edited anymore.
  const editedBooking =
    editor.mode === 'edit' ? bookings.find((b) => b.id === editor.booking.id) : undefined;
  const editLocked = editor.mode === 'edit' && editedBooking && isReadOnly(editedBooking, now);

  const timeline = (() => {
    if (query.isPending) return <TimelineSkeleton />;
    if (query.isError && !query.data) {
      return (
        <ErrorState
          message={query.error.message}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      );
    }
    return (
      <Stack spacing={2}>
        {query.isError && (
          <ErrorState
            stale
            message={query.error.message}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        )}
        {bookings.length === 0 && (
          <EmptyState
            message={
              pastDate
                ? 'В этот день броней не было.'
                : firstFreeStart
                  ? 'На эту дату броней пока нет — переговорная свободна весь день.'
                  : 'Броней нет, но свободного времени на сегодня уже не осталось.'
            }
            {...(!pastDate && firstFreeStart && { onCreate: () => selectSlot(firstFreeStart) })}
          />
        )}
        <DayTimeline
          date={date}
          bookings={bookings}
          now={now}
          {...(editor.mode === 'edit' && { editingId: editor.booking.id })}
          {...(highlightId && { highlightId })}
          {...(focusRequest && { focusRequest })}
          onSelectSlot={selectSlot}
          onSelectBooking={openEdit}
        />
      </Stack>
    );
  })();

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 2, md: 4 } }}>
      <Box component="header" sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1" sx={{ fontSize: { xs: 26, md: 34 } }}>
          Бронирование переговорной
        </Typography>
        <Typography color="text.secondary">
          Рабочий день {toTime(WORKDAY_START)}–{toTime(WORKDAY_END)} · шаг 30 минут · от{' '}
          {MIN_DURATION} минут до {MAX_DURATION / 60} часов
        </Typography>
      </Box>

      <Stack
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ mb: 2, alignItems: 'center', flexWrap: 'wrap' }}
        role="group"
        aria-label="Выбор даты"
      >
        <IconButton aria-label="Предыдущий день" onClick={() => changeDate(addDays(date, -1))}>
          <ChevronLeftIcon />
        </IconButton>
        <DatePicker
          label="Дата"
          value={dayjs(date)}
          onChange={(value) => {
            if (value?.isValid()) changeDate(value.format('YYYY-MM-DD'));
          }}
          slotProps={{ textField: { size: 'small', sx: { width: 170 } } }}
        />
        <IconButton aria-label="Следующий день" onClick={() => changeDate(addDays(date, 1))}>
          <ChevronRightIcon />
        </IconButton>
        <Button onClick={() => changeDate(now.date)} disabled={date === now.date}>
          Сегодня
        </Button>
      </Stack>

      {pastDate && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Прошедшая дата — только просмотр. Создавать и изменять брони на неё нельзя.
        </Alert>
      )}

      <Grid container spacing={3} sx={{ alignItems: 'flex-start' }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Paper component="section" aria-labelledby="day-title" sx={{ p: { xs: 2, md: 3 } }}>
            <Typography id="day-title" variant="h6" component="h2" sx={{ mb: 1 }}>
              {formatDateLong(date)}
            </Typography>
            {/* Background refresh indicator: keeps the layout stable. */}
            <Box sx={{ height: 4, mb: 1 }}>
              {query.isFetching && !query.isPending && (
                <LinearProgress aria-label="Обновление списка броней" />
              )}
            </Box>
            {timeline}
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, md: 5 }} sx={{ position: { md: 'sticky' }, top: { md: 16 } }}>
          <Paper component="section" sx={{ p: { xs: 2, md: 3 } }}>
            {goneMessage && (
              <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setGoneMessage(undefined)}>
                {goneMessage}
              </Alert>
            )}
            {pastDate ? (
              <Typography color="text.secondary">
                Бронирование на прошедшую дату недоступно. Выберите сегодняшнюю или будущую дату.
              </Typography>
            ) : editLocked ? (
              <Alert severity="info" action={<Button onClick={() => openCreate()}>Понятно</Button>}>
                Бронь уже началась — изменить её нельзя.
              </Alert>
            ) : (
              <BookingForm
                key={editor.key}
                date={date}
                bookings={bookings}
                now={now}
                focusOnMount={editor.focus}
                {...(editor.mode === 'edit' && { booking: editor.booking })}
                {...(editor.mode === 'create' && editor.prefill && { prefill: editor.prefill })}
                onSaved={(saved, kind) => {
                  notify({ message: kind === 'created' ? 'Бронь создана' : 'Изменения сохранены' });
                  setFocusRequest({ id: saved.id });
                  openCreate(undefined, false);
                }}
                onDeleted={(alreadyGone) => {
                  notify(
                    alreadyGone
                      ? { message: 'Бронь уже была удалена', severity: 'info' }
                      : { message: 'Бронь удалена' }
                  );
                  openCreate();
                }}
                onCancel={() => openCreate()}
                onConflict={(conflicting) => {
                  if (conflicting) setHighlightId(conflicting.id);
                }}
                onGone={(message) => {
                  setGoneMessage(`${message}. Список броней обновлён.`);
                  openCreate(undefined, false);
                }}
              />
            )}
          </Paper>
        </Grid>
      </Grid>
    </Container>
  );
}
