import type { AlertColor } from '@mui/material/Alert';
import { createContext, useContext } from 'react';

export interface Notice {
  message: string;
  severity?: AlertColor;
}

export const SnackbarContext = createContext<(notice: Notice) => void>(() => undefined);

/** Shows a short, auto-hiding message (success confirmations and the like). */
export const useNotify = () => useContext(SnackbarContext);
