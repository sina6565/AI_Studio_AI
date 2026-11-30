import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Chip, Container, Grid, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import CodeRoundedIcon from '@mui/icons-material/CodeRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import apiClient from '../services/api';
import './WebsiteBuilder.css';

type SiteKind = 'portfolio' | 'business' | 'product';
type Palette = 'midnight' | 'light' | 'ocean';
const STORAGE_KEY = 'sina-website-builder-draft-v1';

const copy: Record<'en' | 'fa', Record<string, string>> = {
  en: {
    eyebrow: 'SINA WEBSITE BUILDER', title: 'Turn your idea into a website', subtitle: 'Describe your site, choose a visual direction, then generate, edit and preview a real HTML artifact.',
    name: 'Website / brand name', tagline: 'Main headline', brief: 'What is this website about?', email: 'Contact email (optional)', kind: 'Website type', palette: 'Visual theme',
    portfolio: 'Portfolio', business: 'Business', product: 'Product landing page', midnight: 'Midnight neon', light: 'Clean light', ocean: 'Ocean blue',
    generate: 'Generate website', preview: 'Live preview', source: 'HTML source', download: 'Download HTML', editHint: 'Edit the generated HTML directly, preview it in the sandbox, or download it as a standalone file.',
    draft: 'Your website preview will appear here.', briefRequired: 'Describe the website.', emailInvalid: 'Enter a valid contact email or leave it empty.', failed: 'Website generation failed.',
    submitting: 'Submitting website build...', queued: 'Website build queued...', processing: 'Building your website...', completed: 'Website generated successfully.',
    timeout: 'The build is taking longer than expected. Check the Jobs page for its status.', job: 'Job',
    honest: 'This currently uses SINA’s local template engine. Paid APIs, AI-written copy and hosted publishing are not connected.', restore: 'Restored your last website draft from this browser session.',
  },
  fa: {
    eyebrow: 'سازنده وب‌سایت سینا', title: 'ایده‌ات را به وب‌سایت تبدیل کن', subtitle: 'موضوع سایت را بنویس، سبک بصری را انتخاب کن و خروجی واقعی HTML را بساز، ویرایش و پیش‌نمایش کن.',
    name: 'نام وب‌سایت یا برند', tagline: 'تیتر اصلی', brief: 'این وب‌سایت درباره چیست؟', email: 'ایمیل تماس (اختیاری)', kind: 'نوع وب‌سایت', palette: 'تم ظاهری',
    portfolio: 'نمونه‌کار', business: 'کسب‌وکار', product: 'صفحه معرفی محصول', midnight: 'نئون نیمه‌شب', light: 'روشن و مینیمال', ocean: 'آبی اقیانوسی',
    generate: 'ساخت وب‌سایت', preview: 'پیش‌نمایش زنده', source: 'کد HTML', download: 'دریافت فایل HTML', editHint: 'کد HTML را مستقیم ویرایش کن، در محیط ایزوله ببین یا به‌صورت فایل مستقل دریافت کن.',
    draft: 'پیش‌نمایش وب‌سایت اینجا نمایش داده می‌شود.', briefRequired: 'موضوع وب‌سایت را توضیح بده.', emailInvalid: 'ایمیل معتبر وارد کن یا این قسمت را خالی بگذار.', failed: 'ساخت وب‌سایت ناموفق بود.',
    submitting: 'در حال ثبت درخواست ساخت وب‌سایت...', queued: 'درخواست ساخت وب‌سایت در صف قرار گرفت...', processing: 'در حال ساخت وب‌سایت...', completed: 'وب‌سایت با موفقیت ساخته شد.',
    timeout: 'ساخت بیش از حد معمول طول کشید؛ وضعیت را در صفحه وظایف بررسی کن.', job: 'شناسه کار',
    honest: 'در حال حاضر وب‌سایت با موتور قالب‌ساز محلی سینا تولید می‌شود. API پولی، تولید متن با هوش مصنوعی و انتشار میزبانی‌شده متصل نیستند.', restore: 'پیش‌نویس قبلی از نشست همین مرورگر بازیابی شد.',
  },
};

function decodeHtmlDataUrl(value?: string): string {
  const prefix = 'data:text/html;charset=utf-8;base64,';
  if (!value?.startsWith(prefix)) return '';
  try {
    const binary = window.atob(value.slice(prefix.length));
    return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
  } catch { return ''; }
}

function deriveName(brief: string): string {
  const candidate = brief.trim().split(/\s+/).slice(0, 5).join(' ').slice(0, 70);
  return candidate || 'SINA Website';
}

function slugify(value: string): string {
  const slug = value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return slug || 'sina-website';
}

const WebsiteBuilder: React.FC = () => {
  const [searchParams] = useSearchParams();
  const language = (localStorage.getItem('language') || 'en').startsWith('fa') ? 'fa' : 'en';
  const t = copy[language];
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [brief, setBrief] = useState(() => searchParams.get('prompt') || '');
  const [contactEmail, setContactEmail] = useState('');
  const [kind, setKind] = useState<SiteKind>('business');
  const [palette, setPalette] = useState<Palette>('midnight');
  const [html, setHtml] = useState('');
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [jobId, setJobId] = useState('');
  const direction = language === 'fa' ? 'rtl' : 'ltr';

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const draft = JSON.parse(saved) as { html?: unknown; name?: unknown; tagline?: unknown; brief?: unknown; kind?: unknown; palette?: unknown };
      if (typeof draft.html === 'string') setHtml(draft.html);
      if (!searchParams.get('prompt') && typeof draft.brief === 'string') setBrief(draft.brief);
      if (typeof draft.name === 'string') setName(draft.name);
      if (typeof draft.tagline === 'string') setTagline(draft.tagline);
      if (draft.kind === 'portfolio' || draft.kind === 'business' || draft.kind === 'product') setKind(draft.kind);
      if (draft.palette === 'midnight' || draft.palette === 'light' || draft.palette === 'ocean') setPalette(draft.palette);
      if (typeof draft.html === 'string' && draft.html) setStatus(t.restore);
    } catch { sessionStorage.removeItem(STORAGE_KEY); }
  }, [searchParams, t.restore]);

  useEffect(() => {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ html, name, tagline, brief, kind, palette })); } catch { /* Storage can be disabled or full; generation remains available. */ }
  }, [html, name, tagline, brief, kind, palette]);

  const previewDocument = useMemo(
    () => html || '<!doctype html><html><body style="font-family:system-ui;padding:40px;background:#080b18;color:white"><h1>SINA Website Builder</h1><p>Build your first website draft.</p></body></html>',
    [html],
  );

  const build = async () => {
    setError(''); setStatus(''); setJobId('');
    const cleanBrief = brief.trim();
    if (!cleanBrief) { setError(t.briefRequired); return; }
    if (contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) { setError(t.emailInvalid); return; }
    const websiteName = name.trim() || deriveName(cleanBrief);
    const headline = tagline.trim() || cleanBrief.slice(0, 150);
    setLoading(true); setStatus(t.submitting);
    try {
      const created = await apiClient.createWebsiteJob({
        name: websiteName, tagline: headline, description: cleanBrief, kind, palette,
        language: language as 'en' | 'fa',
        ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
      });
      const nextJobId = created.data?.jobId;
      if (!created.success || !nextJobId) throw new Error(created.error?.message || t.failed);
      setJobId(nextJobId); setStatus(t.queued);
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
        const response = await apiClient.getJobStatus(nextJobId);
        const job = response.data;
        if (!response.success || !job) throw new Error(response.error?.message || t.failed);
        if (job.status === 'failed' || job.status === 'cancelled') throw new Error(job.error?.message || t.failed);
        if (job.status === 'completed') {
          const artifact = String(job.result?.metadata?.html || job.output?.metadata?.html || decodeHtmlDataUrl(job.result?.contentUrl || job.output?.url) || '');
          if (!/^\s*<!doctype html/i.test(artifact)) throw new Error('The job completed but no valid HTML artifact was returned.');
          setHtml(artifact); setName(websiteName); setTagline(headline); setTab('preview'); setStatus(t.completed); return;
        }
        setStatus(job.status === 'processing' ? t.processing : t.queued);
      }
      throw new Error(t.timeout);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.failed); setStatus('');
    } finally { setLoading(false); }
  };

  const download = () => {
    if (!html) return;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${slugify(name || deriveName(brief))}.html`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Container maxWidth="xl" className="website-builder" dir={direction} sx={{ py: { xs: 2, md: 4 } }}>
      <Stack spacing={1} sx={{ mb: 3 }}><Chip label={t.eyebrow} color="info" variant="outlined" sx={{ alignSelf: 'flex-start', letterSpacing: 1 }} /><Typography variant="h3" fontWeight={800}>{t.title}</Typography><Typography color="text.secondary">{t.subtitle}</Typography></Stack>
      <Alert severity="info" sx={{ mb: 3 }}>{t.honest}</Alert>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {status && <Alert severity={status === t.completed || status === t.restore ? 'success' : 'info'} sx={{ mb: 2 }}>{status}{jobId ? ` · ${t.job}: ${jobId}` : ''}</Alert>}
      <Grid container spacing={3}>
        <Grid item xs={12} md={4}><Paper className="website-builder-panel" sx={{ p: { xs: 2, md: 3 } }}><Stack spacing={2}>
          <TextField label={t.name} value={name} onChange={(event) => setName(event.target.value)} fullWidth disabled={loading} inputProps={{ maxLength: 70 }} />
          <TextField label={t.tagline} value={tagline} onChange={(event) => setTagline(event.target.value)} fullWidth disabled={loading} inputProps={{ maxLength: 160 }} />
          <TextField label={t.brief} value={brief} onChange={(event) => setBrief(event.target.value)} fullWidth multiline minRows={4} disabled={loading} inputProps={{ maxLength: 2000 }} />
          <TextField label={t.email} type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} fullWidth disabled={loading} inputProps={{ maxLength: 254 }} />
          <TextField select label={t.kind} value={kind} onChange={(event) => setKind(event.target.value as SiteKind)} disabled={loading}><MenuItem value="portfolio">{t.portfolio}</MenuItem><MenuItem value="business">{t.business}</MenuItem><MenuItem value="product">{t.product}</MenuItem></TextField>
          <TextField select label={t.palette} value={palette} onChange={(event) => setPalette(event.target.value as Palette)} disabled={loading}><MenuItem value="midnight">{t.midnight}</MenuItem><MenuItem value="light">{t.light}</MenuItem><MenuItem value="ocean">{t.ocean}</MenuItem></TextField>
          <Button variant="contained" size="large" onClick={() => void build()} disabled={loading || !brief.trim()} startIcon={<CodeRoundedIcon />}>{loading ? t.processing : t.generate}</Button>
        </Stack></Paper></Grid>
        <Grid item xs={12} md={8}><Paper className="website-builder-preview" sx={{ overflow: 'hidden' }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ p: 2, borderBottom: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1}><Button size="small" variant={tab === 'preview' ? 'contained' : 'text'} onClick={() => setTab('preview')} startIcon={<VisibilityRoundedIcon />}>{t.preview}</Button><Button size="small" variant={tab === 'code' ? 'contained' : 'text'} onClick={() => setTab('code')} startIcon={<CodeRoundedIcon />}>{t.source}</Button></Stack>
            <Button size="small" variant="outlined" disabled={!html} onClick={download} startIcon={<DownloadRoundedIcon />}>{t.download}</Button>
          </Stack>
          {tab === 'preview' ? <div className="website-builder-frame"><iframe title="Website live preview" srcDoc={previewDocument} sandbox="" /></div> : <div style={{ padding: 16 }}><Typography variant="caption" color="text.secondary">{t.editHint}</Typography><TextField value={html} onChange={(event) => setHtml(event.target.value)} multiline minRows={20} fullWidth sx={{ mt: 2, '& textarea': { fontFamily: 'monospace', fontSize: 12 } }} /></div>}
          {!html && <Typography color="text.secondary" sx={{ p: 3 }}>{t.draft}</Typography>}
        </Paper></Grid>
      </Grid>
    </Container>
  );
};

export default WebsiteBuilder;
