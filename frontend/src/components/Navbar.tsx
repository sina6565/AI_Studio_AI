import React from 'react';
import {
  AppBar,
  Toolbar,
  Button,
  Stack,
  useMediaQuery,
  useTheme,
  Menu,
  MenuItem,
} from '@mui/material';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import apiClient from '../services/api';
import LanguageToggle from './LanguageToggle';
import CreditBadge from './CreditBadge';

const Navbar: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const isLoggedIn = !!apiClient.getToken();

  const handleLogout = async () => {
    try {
      await apiClient.logout();
    } catch (err) {
      console.error(err);
    }
    apiClient.clearToken();
    setAnchorEl(null);
    navigate('/login');
  };

  return (
    <AppBar position="static">
      <Toolbar>
        <div style={{ flexGrow: 1 }}>
          <RouterLink to={isLoggedIn ? '/dashboard' : '/'} style={{ textDecoration: 'none', color: 'white' }}>
            <Button color="inherit" size={isMobile ? 'small' : 'medium'}>
              {t('app.title')}
            </Button>
          </RouterLink>
        </div>
        <Stack direction="row" spacing={1} alignItems="center">
          {isLoggedIn && (
            <>
              <RouterLink to="/dashboard" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Button color="inherit">{t('nav.home')}</Button>
              </RouterLink>
              <RouterLink to="/studio" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Button color="inherit">{t('nav.create')}</Button>
              </RouterLink>
              <RouterLink to="/studio/3d" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Button color="inherit">{t('nav.game3d')}</Button>
              </RouterLink>
              <RouterLink to="/website-builder" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Button color="inherit">{t('nav.websiteBuilder')}</Button>
              </RouterLink>
              <RouterLink to="/projects" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Button color="inherit">{t('nav.projects')}</Button>
              </RouterLink>
              <RouterLink to="/jobs" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Button color="inherit">{t('nav.jobs')}</Button>
              </RouterLink>
              <RouterLink to="/" style={{ textDecoration: 'none', color: 'inherit' }}>
                <Button color="inherit">{t('nav.universe')}</Button>
              </RouterLink>
            </>
          )}
          {isLoggedIn && <CreditBadge />}
          <LanguageToggle compact={isMobile} />
          {isLoggedIn && (
            <>
              <Button
                color="inherit"
                onClick={(e) => setAnchorEl(e.currentTarget)}
              >
                ⋮
              </Button>
              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={() => setAnchorEl(null)}
              >
                <MenuItem onClick={handleLogout}>
                  {t('nav.logout')}
                </MenuItem>
              </Menu>
            </>
          )}
        </Stack>
      </Toolbar>
    </AppBar>
  );
};

export default Navbar;
