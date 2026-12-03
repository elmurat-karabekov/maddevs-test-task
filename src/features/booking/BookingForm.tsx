import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useCreateBooking, useDeleteBooking, useUpdateBooking } from '../../api/queries';
import { isApiError, isApiErrorCode } from '../../api/types';
import {
  createBookingFormSchema,
  getEndOptions,
  getStartOptions,
  pickEnd,
  TITLE_MAX_LENGTH,
  type Booking,
  type BookingFormInput,
  type BookingFormOutput,
  type DateString,
  type Now,
  type TimeOption,
  type TimeString,
} from '../../domain/booking';
import { DeleteDialog } from './DeleteDialog';

export interface BookingFormProps {
  date: DateString;
  bookings: readonly Booking[];
  now: Now;
  /** Edit mode when set. */
  booking?: Booking;
  /** Create mode: values picked on the timeline. */
  prefill?: { start: TimeString; end: TimeString };
  /** Move focus to the heading on mount (after the user picked a slot or a booking). */
  focusOnMount?: boolean;
  onSaved: (booking: Booking, kind: 'created' | 'updated') => void;
  onDeleted: (alreadyGone: boolean) => void;
  onCancel: () => void;
  /** 409: the server reported a booking that took the time. */
  onConflict: (conflicting: Booking | undefined) => void;
  /** Edit mode: the booking was deleted elsewhere or has started meanwhile. */
  onGone: (message: string) => void;
}

interface ServerAlert {
  title?: string;
  message: string;
}

const FIELDS = new Set(['start', 'end', 'title']);

/** Options with the reason shown next to disabled entries. */
function renderOptions(options: TimeOption[]) {
  return options.map((option) => (
    <MenuItem key={option.value} value={option.value} disabled={option.disabled}>
      <ListItemText
        primary={option.value}
        secondary={option.reason}
        slotProps={{ secondary: { variant: 'caption' } }}
        sx={{ my: 0, display: 'flex', gap: 1, alignItems: 'baseline' }}
      />
    </MenuItem>
  ));
}

/**
 * Create / edit form. Options in the selects come from the domain (`options.ts`), and
 * the same rules validate on submit (`createBookingFormSchema`). The server stays the
 * source of truth: its 409 / 400 / 404 are mapped back to the form without losing input.
 */
export function BookingForm({
  date,
  bookings,
  now,
  booking,
  prefill,
  focusOnMount = false,
  onSaved,
  onDeleted,
  onCancel,
  onConflict,
  onGone,
}: BookingFormProps) {
  const isEdit = booking !== undefined;
  const ctx = useMemo(
    () => ({ date, bookings, now, ...(booking && { excludeId: booking.id }) }),
    [date, bookings, now, booking]
  );
  // Rebuilt when bookings or the clock change; RHF reads the latest resolver on submit.
  const resolver = useMemo(() => zodResolver(createBookingFormSchema(ctx)), [ctx]);

  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    setError,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<BookingFormInput, unknown, BookingFormOutput>({
    resolver,
    defaultValues: booking
      ? { date, start: booking.start, end: booking.end, title: booking.title ?? '' }
      : { date, start: prefill?.start ?? '', end: prefill?.end ?? '', title: '' },
  });

  const start = useWatch({ control, name: 'start' });
  const startOptions = useMemo(() => getStartOptions(ctx), [ctx]);
  const endOptions = useMemo(() => getEndOptions(start, ctx), [start, ctx]);

  const createMutation = useCreateBooking();
  const updateMutation = useUpdateBooking();
  const deleteMutation = useDeleteBooking();
  const [serverAlert, setServerAlert] = useState<ServerAlert>();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();

  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusOnMount) return;
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [focusOnMount]);

  const handleServerError = (error: unknown) => {
    if (!isApiError(error)) {
      setServerAlert({ message: 'Что-то пошло не так. Попробуйте ещё раз' });
      return;
    }
    switch (error.code) {
      case 'CONFLICT':
        // Rule 8: clear message, the list is already refreshed, the input is kept.
        setServerAlert({
          title: 'Это время только что заняли',
          message: `${error.message}. Список броней обновлён — выберите другое время.`,
        });
        onConflict(error.conflictingBooking);
        return;
      case 'VALIDATION': {
        const fieldErrors = error.details.filter((d) => FIELDS.has(d.field));
        fieldErrors.forEach((d) =>
          setError(d.field as 'start' | 'end' | 'title', { type: 'server', message: d.message })
        );
        if (fieldErrors.length === 0) setServerAlert({ message: error.message });
        return;
      }
      case 'NOT_FOUND':
      case 'READ_ONLY':
        if (isEdit) {
          onGone(error.message);
          return;
        }
        setServerAlert({ message: error.message });
        return;
      default:
        // Network / 500 / unknown: nothing was saved, the input stays for a retry.
        setServerAlert({ title: 'Не удалось сохранить', message: error.message });
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setServerAlert(undefined);
    try {
      if (booking) {
        const saved = await updateMutation.mutateAsync({
          id: booking.id,
          date: booking.date,
          // An explicit empty title clears it on the server.
          patch: { start: values.start, end: values.end, title: values.title ?? '' },
        });
        onSaved(saved, 'updated');
      } else {
        const saved = await createMutation.mutateAsync({
          date,
          start: values.start,
          end: values.end,
          ...(values.title && { title: values.title }),
        });
        onSaved(saved, 'created');
      }
    } catch (error) {
      handleServerError(error);
    }
  });

  const confirmDelete = async () => {
    if (!booking) return;
    setDeleteError(undefined);
    try {
      await deleteMutation.mutateAsync({ id: booking.id, date: booking.date });
      setDeleteOpen(false);
      onDeleted(false);
    } catch (error) {
      if (isApiErrorCode(error, 'NOT_FOUND')) {
        setDeleteOpen(false);
        onDeleted(true);
      } else if (isApiErrorCode(error, 'READ_ONLY')) {
        setDeleteOpen(false);
        onGone(error.message);
      } else {
        setDeleteError(isApiError(error) ? error.message : 'Не удалось удалить бронь');
      }
    }
  };

  const locked = isSubmitting || deleteMutation.isPending;
  const noFreeTime = startOptions.every((o) => o.disabled);

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-labelledby="booking-form-title"
    >
      <Typography
        id="booking-form-title"
        ref={headingRef}
        tabIndex={-1}
        variant="h6"
        component="h2"
        sx={{ mb: 2, '&:focus': { outline: 'none' } }}
      >
        {isEdit ? 'Редактирование брони' : 'Новая бронь'}
      </Typography>

      <Stack spacing={2}>
        {serverAlert && (
          <Alert severity="error" onClose={() => setServerAlert(undefined)}>
            {serverAlert.title && <AlertTitle>{serverAlert.title}</AlertTitle>}
            {serverAlert.message}
          </Alert>
        )}

        {!isEdit && noFreeTime && (
          <Alert severity="info">На эту дату свободного времени не осталось.</Alert>
        )}

        <Stack direction="row" spacing={2}>
          <Controller
            control={control}
            name="start"
            render={({ field }) => (
              <TextField
                {...field}
                onChange={(event) => {
                  const next = event.target.value;
                  field.onChange(next);
                  // Keep the end valid for the new start (next booking, 2 h max, 18:00).
                  setValue('end', pickEnd(next, getValues('end'), ctx), {
                    shouldValidate: isSubmitted,
                  });
                }}
                select
                fullWidth
                required
                label="Начало"
                disabled={locked}
                error={errors.start !== undefined}
                helperText={errors.start?.message ?? ' '}
              >
                {renderOptions(startOptions)}
              </TextField>
            )}
          />
          <Controller
            control={control}
            name="end"
            render={({ field }) => (
              <TextField
                {...field}
                select
                fullWidth
                required
                label="Окончание"
                disabled={locked || !start}
                error={errors.end !== undefined}
                helperText={errors.end?.message ?? (start ? ' ' : 'Сначала выберите начало')}
              >
                {renderOptions(endOptions)}
              </TextField>
            )}
          />
        </Stack>

        <Controller
          control={control}
          name="title"
          render={({ field }) => (
            <TextField
              {...field}
              value={field.value ?? ''}
              label="Название"
              placeholder="Например, планёрка"
              fullWidth
              disabled={locked}
              error={errors.title !== undefined}
              helperText={errors.title?.message ?? 'Необязательно'}
              slotProps={{ htmlInput: { maxLength: TITLE_MAX_LENGTH } }}
            />
          )}
        />

        {errors.date && <Alert severity="error">{errors.date.message}</Alert>}

        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <Button type="submit" variant="contained" loading={isSubmitting} disabled={locked}>
            {isEdit ? 'Сохранить' : 'Забронировать'}
          </Button>
          <Button onClick={onCancel} disabled={locked}>
            {isEdit ? 'Отмена' : 'Очистить'}
          </Button>
          {isEdit && (
            <Button
              color="error"
              startIcon={<DeleteOutlineIcon />}
              onClick={() => {
                setDeleteError(undefined);
                setDeleteOpen(true);
              }}
              disabled={locked}
              sx={{ ml: { sm: 'auto' } }}
            >
              Удалить
            </Button>
          )}
        </Stack>
      </Stack>

      {booking && (
        <DeleteDialog
          open={deleteOpen}
          booking={booking}
          pending={deleteMutation.isPending}
          {...(deleteError && { error: deleteError })}
          onConfirm={() => void confirmDelete()}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </Box>
  );
}
