import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import type { Booking } from '../../domain/booking';
import { describeBooking } from './format';

interface DeleteDialogProps {
  open: boolean;
  booking: Booking;
  pending: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** MUI's Dialog traps focus and returns it to the trigger (the Delete button) on close. */
export function DeleteDialog({
  open,
  booking,
  pending,
  error,
  onConfirm,
  onClose,
}: DeleteDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={pending ? undefined : onClose}
      aria-labelledby="delete-dialog-title"
      aria-describedby="delete-dialog-description"
    >
      <DialogTitle id="delete-dialog-title">Удалить бронь?</DialogTitle>
      <DialogContent>
        <DialogContentText id="delete-dialog-description">
          {describeBooking(booking)}. Это действие нельзя отменить.
        </DialogContentText>
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={pending}>
          Отмена
        </Button>
        <Button color="error" variant="contained" onClick={onConfirm} loading={pending}>
          Удалить
        </Button>
      </DialogActions>
    </Dialog>
  );
}
