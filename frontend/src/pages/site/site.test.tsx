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
import Terms, { Privacy, UserAgreement } from '../Terms';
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
    const want = ['universe', 'pricing', 'about', 'roadmap', 'contact', 'support', 'investment', 'partners', 'developers', 'privacy', 'terms', 'agreement'];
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

  it('Terms of Use and Privacy Policy name the owner/operator and are no longer marked as drafts', async () => {
    for (const lang of ['en', 'fa']) {
      await i18n.changeLanguage(lang);
      wrap(<Terms />);
      expect(screen.getByTestId('page-badge')).toHaveTextContent(lang === 'en' ? 'Public beta · version 2026-12-25' : 'نسخهٔ آزمایشی عمومی');
      expect(screen.getByTestId('page-badge')).not.toHaveTextContent(/Draft|پیش‌نویس/);
      expect(screen.getByTestId('terms-notice')).toHaveTextContent('Mahdi Safarpour (M. Safarpour)');
      expect(screen.getByTestId('terms-page')).not.toHaveTextContent(/pending legal review|در انتظار بررسی حقوقی/);
      cleanup();
      wrap(<Privacy />);
      expect(screen.getByTestId('privacy-notice')).toHaveTextContent('Mahdi Safarpour (M. Safarpour)');
      expect(screen.getByTestId('privacy-page')).not.toHaveTextContent(/pending legal review|در انتظار بررسی حقوقی/);
      cleanup();
    }
  });

  it('Terms cover every product with one account and explain email use; Privacy Policy lists the same email use', async () => {
    wrap(<Terms />);
    expect(screen.getByRole('heading', { name: '2. One account, one agreement for every product' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '5. How we use your email address' })).toBeInTheDocument();
    expect(screen.getByTestId('terms-page')).toHaveTextContent('We never sell your email address');
    expect(screen.getByTestId('terms-page')).toHaveTextContent('unsubscribe link');
    cleanup();
    wrap(<Privacy />);
    expect(screen.getByTestId('privacy-page')).toHaveTextContent('SINA AI STUDIO network and community updates');
    expect(screen.getByTestId('privacy-page')).toHaveTextContent('stored as one-way hashes');
    expect(screen.getByTestId('privacy-page')).toHaveTextContent('delete your account at any time in the account settings of the app');
  });

  it('Terms cover one account per person, free-credit refunds, takedown, indemnity and the general clauses', async () => {
    wrap(<Terms />);
    const page = screen.getByTestId('terms-page');
    for (const text of ['Each person may hold only one SINA AI STUDIO account', 'users in Iran sign up with a mobile phone number', 'never refunded or redeemed for cash', 'counter-notice', 'indemnify and hold harmless', 'Force majeure', 'Severability', 'Entire agreement', 'Notices', 'Islamic Republic of Iran']) {
      expect(page).toHaveTextContent(text);
    }
    expect(page.querySelectorAll('section.lg-section')).toHaveLength(23);
  });

  it('User Agreement names the operator, the suspension rule, the bounded waiver and Iranian law, in both languages', async () => {
    for (const lang of ['en', 'fa']) {
      await i18n.changeLanguage(lang);
      wrap(<UserAgreement />);
      const page = screen.getByTestId('agreement-page');
      expect(screen.getByTestId('agreement-notice')).toHaveTextContent('Mahdi Safarpour (M. Safarpour)');
      expect(page).toHaveTextContent(lang === 'en' ? 'at its sole discretion and unilaterally' : 'به تشخیص و صلاحدید خود و به‌صورت یک‌جانبه');
      expect(page).toHaveTextContent(lang === 'en' ? 'To the maximum extent permitted by applicable law, you waive' : 'تا حداکثر میزانی که قانون حاکم اجازه می‌دهد، شما هرگونه ادعا');
      expect(page).toHaveTextContent(lang === 'en' ? 'Islamic Republic of Iran' : 'جمهوری اسلامی ایران');
      expect(page.querySelectorAll('section.lg-section')).toHaveLength(22);
      expect(page).toHaveTextContent(lang === 'en' ? 'Each person may hold only one SINA AI STUDIO account' : 'هر شخص فقط می‌تواند یک حساب سینا ای‌آی استودیو داشته باشد');
      cleanup();
    }
  });
});
