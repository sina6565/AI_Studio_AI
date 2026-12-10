import React, { useState, useEffect } from 'react';
import { Container, Grid, Paper, Typography, Card, CardContent, LinearProgress, Alert, Button } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import { User, Job } from '../types';

const Dashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadDashboard = async () => {
      setLoading(true);
      try {
        const userRes = await apiClient.getMe();
        if (userRes.success && userRes.data) {
          setUser(userRes.data);
        }

        const jobsRes = await apiClient.listJobs();
        if (jobsRes.success && jobsRes.data) {
          // Keep the full list in state so dashboard counts are accurate; the recent
      // list is sliced at render time.
      setJobs(jobsRes.data);
        }
      } catch (err: any) {
        if (err.response?.status === 401) {
          navigate('/login');
        } else {
          setError(err.response?.data?.error?.message || t('dashboard.loadFailed'));
        }
      } finally {
        setLoading(false);
      }
    };

    loadDashboard();
  }, [navigate, t]);

  if (loading) return <LinearProgress />;

  const completedJobs = jobs.filter((j) => j.status === 'completed').length;
  const processingJobs = jobs.filter((j) => j.status === 'processing').length;
  const failedJobs = jobs.filter((j) => j.status === 'failed').length;

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {user && (
        <div style={{ marginBottom: 32 }}>
          <Typography variant="h4" gutterBottom>
            {t('app.subtitle')}
          </Typography>
          <Typography variant="body1" color="textSecondary">
            {t('auth.email')}: {user.email}
          </Typography>
        </div>
      )}

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                {t('job.completed')}
              </Typography>
              <Typography variant="h4">{completedJobs}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                {t('job.processing')}
              </Typography>
              <Typography variant="h4">{processingJobs}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                {t('job.failed')}
              </Typography>
              <Typography variant="h4">{failedJobs}</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                {t('dashboard.total')}
              </Typography>
              <Typography variant="h4">{jobs.length}</Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          {t('dashboard.recentJobs')}
        </Typography>
        {jobs.length === 0 ? (
          <Typography color="textSecondary">{t('common.noJobs')}</Typography>
        ) : (
          jobs.slice(0, 5).map((job) => (
            <div
              key={job.id}
              style={{
                padding: '12px 8px',
                borderBottom: '1px solid #eee',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <Typography variant="body2" fontWeight="500">
                  {t(`job.types.${job.type}`, { defaultValue: job.type })}
                </Typography>
                <Typography variant="caption" color="textSecondary">
                  {new Date(job.createdAt).toLocaleString(i18n.language)}
                </Typography>
              </div>
              <Typography
                variant="body2"
                sx={{
                  px: 1,
                  py: 0.5,
                  borderRadius: 1,
                  backgroundColor:
                    job.status === 'completed'
                      ? '#c8e6c9'
                      : job.status === 'failed'
                      ? '#ffcdd2'
                      : '#bbdefb',
                }}
              >
                {t(`job.${job.status}`, { defaultValue: job.status })}
              </Typography>
            </div>
          ))
        )}
        <Button fullWidth sx={{ mt: 2 }} onClick={() => navigate('/jobs')}>
          {t('dashboard.viewAll')}
        </Button>
      </Paper>
    </Container>
  );
};

export default Dashboard;
