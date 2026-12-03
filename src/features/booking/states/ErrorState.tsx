import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Button from '@mui/material/Button';

interface ErrorStateProps {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  /** Compact variant: data is shown, only the background refresh failed. */
  stale?: boolean;
}

export function ErrorState({ message, onRetry, retrying = false, stale = false }: ErrorStateProps) {
  return (
    <Alert
      severity={stale ? 'warning' : 'error'}
      action={
        <Button color="inherit" size="small" onClick={onRetry} loading={retrying}>
          Повторить
        </Button>
      }
    >
      <AlertTitle>
        {stale ? 'Не удалось обновить список броней' : 'Не удалось загрузить брони'}
      </AlertTitle>
      {message}
    </Alert>
  );
}
