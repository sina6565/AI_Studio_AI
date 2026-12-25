import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { telegramApi, type TelegramConfig, type TelegramStatus } from '../../services/credits';

/**
 * Telegram channel discount on the Plus page (docs/TELEGRAM_DISCOUNT.md).
 * Hidden unless the server has the bot configured. The discount itself is
 * applied by the server at checkout, after a live membership check.
 */
const TelegramDiscount: React.FC<{ loggedIn: boolean }> = ({ loggedIn }) => {
  const { t } = useTranslation();
  const [config, setConfig] = useState<TelegramConfig | null>(null);
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [note, setNote] = useState<'openBot' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    telegramApi.config().then(setConfig).catch(() => setConfig(null));
  }, []);

  const check = useCallback(async () => {
    setBusy(true);
    try {
      setStatus(await telegramApi.status());
      setNote(null);
    } catch {
      setNote('failed');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (config?.enabled && loggedIn) void check();
  }, [config?.enabled, loggedIn, check]);

  if (!config?.enabled) return null;
  const percent = config.discountPercent;

  const link = async () => {
    setBusy(true);
    try {
      const { deepLink } = await telegramApi.link();
      window.open(deepLink, '_blank', 'noopener,noreferrer');
      setNote('openBot');
    } catch {
      setNote('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="plus-telegram" data-testid="telegram-discount" sx={{ mt: 4 }}>
      <CardContent>
        <Typography variant="h6" gutterBottom>{t('telegramDiscount.title', { percent })}</Typography>
        <Typography color="text.secondary" paragraph>{t('telegramDiscount.lead', { percent })}</Typography>
        {status?.eligible && <Alert severity="success" sx={{ mb: 2 }}>{t('telegramDiscount.eligible', { percent })}</Alert>}
        {status?.linked && !status.eligible && !status.error && <Alert severity="info" sx={{ mb: 2 }}>{t('telegramDiscount.notMember')}</Alert>}
        {status?.error && <Alert severity="warning" sx={{ mb: 2 }}>{t('telegramDiscount.unavailable')}</Alert>}
        {note && <Alert severity={note === 'failed' ? 'warning' : 'info'} sx={{ mb: 2 }}>{t(`telegramDiscount.${note}`)}</Alert>}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          {config.channelUrl && (
            <Button variant="outlined" href={config.channelUrl} target="_blank" rel="noopener noreferrer" data-testid="telegram-join">
              {t('telegramDiscount.join')}
            </Button>
          )}
          {!loggedIn ? (
            <Button variant="contained" href="/login" data-testid="telegram-signin">{t('telegramDiscount.signIn')}</Button>
          ) : (
            <>
              {!status?.linked && (
                <Button variant="contained" onClick={link} disabled={busy} data-testid="telegram-link">{t('telegramDiscount.link')}</Button>
              )}
              {!status?.eligible && (
                <Button variant="text" onClick={check} disabled={busy} data-testid="telegram-check">{t('telegramDiscount.check')}</Button>
              )}
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
};

export default TelegramDiscount;
