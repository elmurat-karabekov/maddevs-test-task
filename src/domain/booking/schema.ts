import { z } from 'zod';
import { validateBooking, type BookingErrorCode, type ValidationContext } from './rules';
import { isValidDateString, isValidTimeString } from './time';

export const TITLE_MAX_LENGTH = 100;

export const dateStringSchema = z
  .string()
  .refine(isValidDateString, { message: 'Укажите дату в формате ГГГГ-ММ-ДД' });

const timeField = (requiredMessage: string) =>
  z
    .string()
    .min(1, { message: requiredMessage, abort: true })
    .refine(isValidTimeString, { message: 'Укажите время в формате ЧЧ:ММ' });

/** Optional title: trimmed, an empty string becomes `undefined`. */
const titleSchema = z
  .string()
  .trim()
  .max(TITLE_MAX_LENGTH, { message: `Не длиннее ${TITLE_MAX_LENGTH} символов` })
  .optional()
  .transform((value) => (value ? value : undefined));

/**
 * Shape and format only. Shared by the form and the mock server's body parsing.
 * Business rules that need context (past, conflicts) live in `validateBooking`.
 */
export const bookingInputSchema = z.object({
  date: dateStringSchema,
  start: timeField('Выберите время начала'),
  end: timeField('Выберите время окончания'),
  title: titleSchema,
});

/** A stored booking, as returned by the API. */
export const bookingSchema = bookingInputSchema.extend({ id: z.string().min(1) });

/** PATCH body: any subset of the fields. */
export const bookingPatchSchema = bookingInputSchema.partial();

export type BookingFormInput = z.input<typeof bookingInputSchema>;
export type BookingFormOutput = z.output<typeof bookingInputSchema>;

const FORMAT_ERRORS = new Set<BookingErrorCode>(['INVALID_DATE', 'INVALID_TIME']);

/**
 * Form schema = format checks + every business rule, evaluated against the
 * current bookings and clock. Rebuild it whenever the context changes.
 */
export function createBookingFormSchema(ctx: ValidationContext) {
  return bookingInputSchema.superRefine((input, refinement) => {
    for (const error of validateBooking(input, ctx)) {
      // Format errors are already reported by the base schema.
      if (FORMAT_ERRORS.has(error.code)) continue;
      refinement.addIssue({ code: 'custom', path: [error.field], message: error.message });
    }
  });
}
