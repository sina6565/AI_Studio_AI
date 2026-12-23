// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n/config';
import en from '../../i18n/locales/site.en.json';
import fa from '../../i18n/locales/site.fa.json';
import ContactForm from './ContactForm';
import { ContactPage } from './ContactPage';
import AboutPage from './AboutPage';
import Terms, { Privacy } from '../Terms';
import SiteFooter from '../../components/cinematic/SiteFooter';
import { FOOTER_COLUMNS, FOOTER_ROUTES } from '../../components/legal/legalDocs';

const { api } = vi.hoisted(() => ({ api: { sendContact: vi.fn(), getToken: vi.fn(() => null) } }));
vi.mock('../../services/api', () => ({ default: api }));

const wrap = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);

type Tree = string | Tree[] | { [k: string]: Tree };
const leaves = (o: Tree, pre = ''): string[] => (typeof o === 'string' ? [pre]
  : Array.isArray(o) ? o.flatMap((v, i) => leaves(v, `${pre}[${i}]`))
    : Object.entries(o).flatMap(([k, v]) => leaves(v, pre ? `${pre}.${k}` : k)));

describe('site pages', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    await i18n.changeLanguage('en');
  });
  afterEach(cleanup);

  it('site dictionaries have the same keys in English and Persian', () => {
    expect(leaves(fa as Tree).sort()).toEqual(leaves(en as Tree).sort());
  });

  it('footer links every required page and has the language switch and logo', () => {
    wrap(<SiteFooter />);
    const want = ['universe', 'pricing', 'about', 'roadmap', 'contact', 'support', 'investment', 'partners', 'developers', 'privacy', 'terms'];
    expect(FOOTER_COLUMNS.flatMap((c) => c.items).sort()).toEqual([...want].sort());
    for (const k of want) expect(screen.getByTestId(`footer-${k}`)).toHaveAttribute('href', FOOTER_ROUTES[k as keyof typeof FOOTER_ROUTES]);
    expect(screen.getByTestId('language-toggle')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'SINA AI STUDIO' })).toBeInTheDocument();
  });

  it('validates, then posts a contact message with its topic', async () => {
    api.sendContact.mockResolvedValue({ success: true, data: { received: true } });
    wrap(<ContactForm topic="investment" title="Introduce yourself" demo={false} />);
    fireEvent.click(screen.getByTestId('contact-submit'));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(api.sendContact).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('contact-name'), { target: { value: 'Sara' } });
    fireEvent.change(screen.getByTestId('contact-email'), { target: { value: 'sara@example.com' } });
    fireEvent.change(screen.getByTestId('contact-message'), { target: { value: 'We would like to learn more.' } });
    fireEvent.click(screen.getByTestId('contact-submit'));
    expect(await screen.findByTestId('contact-sent')).toBeInTheDocument();
    expect(api.sendContact).toHaveBeenCalledWith(expect.objectContaining({ topic: 'investment', name: 'Sara', email: 'sara@example.com', language: 'en' }));
    expect(api.sendContact.mock.calls[0][0]).not.toHaveProperty('website');
  });

  it('shows the rate-limit message on 429', async () => {
    api.sendContact.mockRejectedValue({ response: { status: 429 } });
    wrap(<ContactForm topic="support" title="Ask for help" demo={false} />);
    fireEvent.change(screen.getByTestId('contact-name'), { target: { value: 'Ali' } });
    fireEvent.change(screen.getByTestId('contact-email'), { target: { value: 'ali@example.com' } });
    fireEvent.change(screen.getByTestId('contact-message'), { target: { value: 'My game build failed twice.' } });
    fireEvent.click(screen.getByTestId('contact-submit'));
    await waitFor(() => expect(screen.getByText(/several messages in a short time/)).toBeInTheDocument());
  });

  it('in the public demo shows a friendly notice and never sends', async () => {
    wrap(<ContactForm topic="contact" title="Send us a message" demo />);
    expect(screen.getByTestId('contact-demo-note')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('contact-name'), { target: { value: 'Ali' } });
    fireEvent.change(screen.getByTestId('contact-email'), { target: { value: 'ali@example.com' } });
    fireEvent.change(screen.getByTestId('contact-message'), { target: { value: 'Hello from the demo page.' } });
    fireEvent.click(screen.getByTestId('contact-submit'));
    expect(await screen.findByTestId('contact-demo-result')).toBeInTheDocument();
    expect(api.sendContact).not.toHaveBeenCalled();
  });

  it('renders each contact page in Persian with its form', async () => {
    await i18n.changeLanguage('fa');
    for (const topic of ['contact', 'support', 'investment', 'developers', 'partners'] as const) {
      wrap(<ContactPage topic={topic} />);
      expect(screen.getByTestId(`contact-form-${topic}`)).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(fa.sitePages.pages[topic].title);
      cleanup();
    }
  });

  it('about page has the six worlds and the roadmap', () => {
    wrap(<AboutPage />);
    expect(screen.getByTestId('roadmap')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(expect.arrayContaining(['GAME', 'WEB', 'VIDEO', 'AUDIO', 'CHARACTER', '3D', 'Shared library', 'Closed beta']));
  });

  it('Terms of Use and Privacy Policy say "Draft — pending legal review" in both languages', async () => {
    for (const lang of ['en', 'fa']) {
      await i18n.changeLanguage(lang);
      wrap(<Terms />);
      expect(screen.getByTestId('draft-badge')).toHaveTextContent(lang === 'en' ? 'Draft — pending legal review' : 'پیش‌نویس — در انتظار بررسی حقوقی');
      expect(screen.getByTestId('terms-draft-note')).toBeInTheDocument();
      cleanup();
      wrap(<Privacy />);
      expect(screen.getByTestId('privacy-draft-note')).toHaveTextContent(lang === 'en' ? 'Draft — pending legal review' : 'پیش‌نویس — در انتظار بررسی حقوقی');
      cleanup();
    }
  });
});
