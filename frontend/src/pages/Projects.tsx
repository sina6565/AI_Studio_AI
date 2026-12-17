import React, { useCallback, useState, useEffect } from 'react';
import { Grid, Paper, Button, Typography, Dialog, TextField, Alert } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import apiClient from '../services/api';
import { parsePlayableGameDefinition } from '../games/playableGame';
import { Job, Project } from '../types';
import CinematicSection from '../components/cinematic/sections/CinematicSection';
import CineLoader from '../components/cinematic/sections/CineLoader';

const Projects: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [projects, setProjects] = useState<Project[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const num = (n: number) => new Intl.NumberFormat(i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US').format(n);
  const [newProject, setNewProject] = useState({ name: '', type: 'mixed_media', description: '' });

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const [projectResponse, jobResponse] = await Promise.all([
        apiClient.listProjects(),
        apiClient.listJobs(),
      ]);
      if (projectResponse.success && projectResponse.data) {
        setProjects(projectResponse.data);
      }
      if (jobResponse.success && jobResponse.data) {
        setJobs(jobResponse.data);
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('projects.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleCreateProject = async () => {
    if (!newProject.name.trim()) {
      setError(t('projects.nameRequired'));
      return;
    }
    try {
      const res = await apiClient.createProject(newProject);
      if (res.success && res.data) {
        setProjects([...projects, res.data]);
        setOpenDialog(false);
        setNewProject({ name: '', type: 'mixed_media', description: '' });
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message || t('projects.createFailed'));
    }
  };

  return (
    <CinematicSection
      section="projects"
      title={t('pages.projects')}
      lead={t('cineUi.projects.lead')}
      stats={loading ? undefined : [
        { label: t('cineUi.projects.count'), value: num(projects.length) },
        { label: t('cineUi.projects.builds'), value: num(jobs.filter((j) => j.type === 'game_build' && j.status === 'completed').length) },
      ]}
      actions={<button type="button" className="cmd" onClick={() => setOpenDialog(true)}>+ {t('common.create')}</button>}
    >
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading ? (
        <CineLoader section="projects" label={t('cineUi.projects.loading')} />
      ) : projects.length === 0 ? (
        <Paper sx={{ p: 3, textAlign: 'center' }}>
          <Typography color="textSecondary">{t('projects.empty')}</Typography>
        </Paper>
      ) : (
        <Grid container spacing={3}>
          {projects.map((project) => {
            const projectId = project.id || project._id || '';
            const gameJobs = jobs.filter(
              (job) =>
                job.type === 'game_build' &&
                ((project.jobs || []).includes(job.id) || job.metadata?.projectId === projectId),
            );
            return (
              <Grid item xs={12} sm={6} md={4} key={projectId || project.name}>
                <Paper sx={{ p: 2.5, height: '100%' }} className="cs-card">
                  <span className="cs-card-code" dir="ltr" aria-hidden="true">ARC-{String(projects.indexOf(project) + 1).padStart(3, '0')}</span>
                  <Typography variant="h6" noWrap>
                    {project.name}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {t(`projects.types.${project.type}`, { defaultValue: project.type })}
                  </Typography>
                  {project.description && (
                    <Typography variant="body2" sx={{ mt: 1 }}>
                      {project.description}
                    </Typography>
                  )}
                  <Typography variant="caption" color="textSecondary" sx={{ mt: 2, display: 'block' }}>
                    {new Date(project.createdAt).toLocaleDateString(i18n.language)}
                  </Typography>

                  <div style={{ marginTop: 16 }}>
                    <Typography variant="subtitle2">{t('projects.gameBuilds')}</Typography>
                    {gameJobs.length === 0 ? (
                      <Typography variant="caption" color="text.secondary">
                        {t('projects.noGameBuilds')}
                      </Typography>
                    ) : (
                      gameJobs.map((job) => {

                        return (
                          <div
                            key={job.id}
                            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8 }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <Typography variant="body2" noWrap>
                                {String(job.input.title || job.id)}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {t(`job.${job.status}`, { defaultValue: job.status })}
                              </Typography>
                              {parsePlayableGameDefinition(job.result?.metadata?.playableGame) && (
                                <Button
                                  size="small"
                                  component={Link}
                                  to={`/play/${encodeURIComponent(job.id)}`}
                                >
                                  {t('projects.playGame')}
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <Button size="small" component={Link} to="/jobs" sx={{ mt: 1 }}>
                      {t('projects.openJobs')}
                    </Button>
                  </div>
                </Paper>
              </Grid>
            );
          })}
        </Grid>
      )}

      <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="sm" fullWidth>
        <div style={{ padding: 24 }}>
          <Typography variant="h6" gutterBottom>
            {t('projects.createTitle')}
          </Typography>
          <TextField
            label={t('projects.nameLabel')}
            value={newProject.name}
            onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
            fullWidth
            sx={{ mb: 2 }}
          />
          <TextField
            label={t('projects.descriptionLabel')}
            value={newProject.description}
            onChange={(e) => setNewProject({ ...newProject, description: e.target.value })}
            multiline
            rows={2}
            fullWidth
            sx={{ mb: 2 }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="contained" onClick={handleCreateProject}>
              {t('common.save')}
            </Button>
            <Button variant="outlined" onClick={() => setOpenDialog(false)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      </Dialog>
    </CinematicSection>
  );
};

export default Projects;
