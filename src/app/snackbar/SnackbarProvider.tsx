import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import { useCallback, useState, type ReactNode } from 'react';
import { SnackbarContext, type Notice } from './SnackbarContext';

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<(Notice & { key: number }) | null>(null);

  const notify = useCallback((next: Notice) => setNotice({ ...next, key: Date.now() }), []);
  const close = (_: unknown, reason?: string) => {
    if (reason !== 'clickaway') setNotice(null);
  };

  return (
    <SnackbarContext value={notify}>
      {children}
      <Snackbar
        key={notice?.key}
        open={notice !== null}
        autoHideDuration={4000}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          onClose={close}
          severity={notice?.severity ?? 'success'}
          variant="filled"
          sx={{ width: '100%' }}
        >
          {notice?.message}
        </Alert>
      </Snackbar>
    </SnackbarContext>
  );
}
