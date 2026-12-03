import AddIcon from '@mui/icons-material/Add';
import EventAvailableIcon from '@mui/icons-material/EventAvailable';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

interface EmptyStateProps {
  /** `undefined` hides the call to action (past date, or no free time left). */
  onCreate?: () => void;
  message: string;
}

export function EmptyState({ onCreate, message }: EmptyStateProps) {
  return (
    <Stack
      spacing={1.5}
      sx={{
        alignItems: 'center',
        py: 3,
        px: 2,
        textAlign: 'center',
        bgcolor: 'action.hover',
        borderRadius: 1,
      }}
    >
      <EventAvailableIcon color="disabled" fontSize="large" aria-hidden />
      <Typography color="text.secondary">{message}</Typography>
      {onCreate && (
        <Button variant="contained" startIcon={<AddIcon />} onClick={onCreate}>
          Создать бронь
        </Button>
      )}
    </Stack>
  );
}
