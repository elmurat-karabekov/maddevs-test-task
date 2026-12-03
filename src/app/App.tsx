import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import 'dayjs/locale/ru';
import { lazy, Suspense, useState } from 'react';
import { BookingPage } from '../features/booking/BookingPage';
import { MOCKS_ENABLED } from './config';
import { createQueryClient } from './queryClient';
import { SnackbarProvider } from './snackbar/SnackbarProvider';
import { theme } from './theme';

// Loaded only with the mock API (it controls the mock server).
const DevPanel = lazy(() => import('../features/dev/DevPanel'));

export function App() {
  const [queryClient] = useState(createQueryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="ru">
          <SnackbarProvider>
            <BookingPage />
            {MOCKS_ENABLED && (
              <Suspense fallback={null}>
                <DevPanel />
              </Suspense>
            )}
          </SnackbarProvider>
        </LocalizationProvider>
      </ThemeProvider>
      <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
    </QueryClientProvider>
  );
}
