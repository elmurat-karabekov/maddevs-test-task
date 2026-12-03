import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';

export function TimelineSkeleton() {
  return (
    <Stack spacing={1} aria-busy="true" aria-label="Загрузка броней">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} variant="rounded" height={i % 3 === 0 ? 72 : 32} />
      ))}
    </Stack>
  );
}
