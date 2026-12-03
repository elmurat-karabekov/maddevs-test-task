import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ScienceIcon from '@mui/icons-material/Science';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { bookingKeys } from '../../api/queries';
import { useNotify } from '../../app/snackbar/SnackbarContext';
import type { DevSettings, Latency } from '../../mocks/devSettings';
import { bookingStore, devSettings } from '../../mocks/browser';

const LATENCY_LABELS: Record<Latency, string> = {
  none: 'Без задержки',
  realistic: '400–800 мс',
  slow: '2–3 секунды',
};

const CONFLICT_RATES = [0, 0.2, 0.5, 1];

/**
 * Demo-only controls of the mock server, so reviewers can reproduce
 * loading, server errors and conflicts (rule 8) on the deployed app.
 */
export default function DevPanel() {
  const settings = useSyncExternalStore(devSettings.subscribe, devSettings.get);
  const queryClient = useQueryClient();
  const notify = useNotify();

  const refetchBookings = () => queryClient.invalidateQueries({ queryKey: bookingKeys.all });
  const update = (patch: Partial<DevSettings>) => devSettings.update(patch);

  return (
    <Container maxWidth="lg" sx={{ pb: 4 }}>
      <Accordion
        disableGutters
        sx={{ bgcolor: 'background.paper', '&::before': { display: 'none' } }}
      >
        <AccordionSummary
          expandIcon={<ExpandMoreIcon />}
          aria-controls="dev-panel"
          id="dev-panel-header"
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <ScienceIcon color="secondary" fontSize="small" aria-hidden />
            <Typography sx={{ fontWeight: 600 }}>Демо-настройки mock API</Typography>
            <Typography variant="body2" color="text.secondary">
              (только для демо)
            </Typography>
          </Stack>
        </AccordionSummary>
        <AccordionDetails id="dev-panel">
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Бэкенда нет: запросы обрабатывает MSW прямо в браузере, данные хранятся в localStorage.
            Здесь можно воспроизвести задержки, ошибки и конфликты.
          </Typography>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2 }}>
            <TextField
              select
              size="small"
              label="Задержка ответа"
              value={settings.latency}
              onChange={(e) => update({ latency: e.target.value as Latency })}
              sx={{ minWidth: 200 }}
            >
              {Object.entries(LATENCY_LABELS).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Случайные конфликты (409)"
              value={settings.conflictRate}
              onChange={(e) => update({ conflictRate: Number(e.target.value) })}
              helperText="Доля сохранений, которые «перехватит» другой сотрудник"
              sx={{ minWidth: 260 }}
            >
              {CONFLICT_RATES.map((rate) => (
                <MenuItem key={rate} value={rate}>
                  {rate === 0 ? 'Выключены' : `${rate * 100}%`}
                </MenuItem>
              ))}
            </TextField>
          </Stack>

          <Stack spacing={0.5} sx={{ mb: 2 }}>
            <FormControlLabel
              control={
                <Switch
                  checked={settings.forceConflict}
                  onChange={(e) => update({ forceConflict: e.target.checked })}
                />
              }
              label="Следующее сохранение вернёт конфликт (409): другой сотрудник займёт часть выбранного времени"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={settings.serverError}
                  onChange={(e) => {
                    update({ serverError: e.target.checked });
                    void refetchBookings();
                  }}
                />
              }
              label="Сервер недоступен: все запросы возвращают 500"
            />
          </Stack>

          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            <Button
              variant="outlined"
              onClick={() => {
                bookingStore.reset();
                void refetchBookings();
                notify({ message: 'Демо-данные восстановлены', severity: 'info' });
              }}
            >
              Сбросить данные
            </Button>
            <Button
              onClick={() => {
                devSettings.reset();
                void refetchBookings();
              }}
            >
              Сбросить настройки
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>
    </Container>
  );
}
