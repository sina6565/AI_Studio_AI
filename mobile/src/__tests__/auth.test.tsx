import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import i18n from '../i18n/config';
// jest.mock calls below are hoisted above these imports by babel-jest.
import AuthScreen from '../screens/AuthScreen';
import { toLatinDigits } from '../services/api';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('../config', () => ({
  ...jest.requireActual('../config'),
  WEB_URL: 'https://sina.example',
}));

const mockSignIn = jest.fn();
jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ authenticated: false, signIn: mockSignIn, signOut: jest.fn() }),
}));

const mockProviders = jest.fn();
const mockPhoneStart = jest.fn();
const mockPhoneVerify = jest.fn();
const mockRegister = jest.fn();
const mockLogin = jest.fn();
jest.mock('../services/api', () => ({
  ...jest.requireActual('../services/api'),
  __esModule: true,
  default: {
    getAuthProviders: () => mockProviders(),
    phoneStart: (...a: unknown[]) => mockPhoneStart(...a),
    phoneVerify: (...a: unknown[]) => mockPhoneVerify(...a),
    register: (...a: unknown[]) => mockRegister(...a),
    login: (...a: unknown[]) => mockLogin(...a),
  },
}));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  for (const m of [mockSignIn, mockProviders, mockPhoneStart, mockPhoneVerify, mockRegister, mockLogin]) m.mockReset();
  mockProviders.mockResolvedValue({ email: true, google: null, phone: { mode: 'test' } });
});

describe('toLatinDigits', () => {
  it('turns Persian and Arabic-Indic digits into ASCII', () => {
    expect(toLatinDigits('۱۲۳۴۵۶')).toBe('123456');
    expect(toLatinDigits('٠٩٨')).toBe('098');
    expect(toLatinDigits('42')).toBe('42');
  });
});

describe('AuthScreen phone sign-in', () => {
  it('hides the phone method when the server does not offer it', async () => {
    mockProviders.mockResolvedValue({ email: true, google: null, phone: null });
    await render(<AuthScreen />);
    await waitFor(() => expect(mockProviders).toHaveBeenCalled());
    expect(screen.queryByTestId('auth-method-phone')).toBeNull();
  });

  it('sends a code, shows the test-mode code, verifies and signs in', async () => {
    mockPhoneStart.mockResolvedValue({ phone: '+989123456789', expiresInSeconds: 300, mode: 'test', devCode: '123456' });
    mockPhoneVerify.mockResolvedValue({ token: 't', user: { id: 'u' }, created: true });
    await render(<AuthScreen />);
    await fireEvent.press(await screen.findByTestId('auth-method-phone'));
    await fireEvent.changeText(screen.getByTestId('auth-phone'), '09123456789');

    // The agreement is required before a code can be sent.
    await fireEvent.press(screen.getByText('Send code'));
    expect(mockPhoneStart).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('auth-agree'));
    await fireEvent.press(screen.getByText('Send code'));
    await waitFor(() => expect(mockPhoneStart).toHaveBeenCalledWith('09123456789'));

    expect(await screen.findByTestId('auth-dev-code')).toBeTruthy();
    expect(screen.getByText(/your code is 123456/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('auth-code'), '123456');
    await fireEvent.press(screen.getByText('Verify and sign in'));
    await waitFor(() => expect(mockPhoneVerify).toHaveBeenCalledWith('+989123456789', '123456'));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalled());
  });

  it('shows the server error when the code is wrong', async () => {
    mockPhoneStart.mockResolvedValue({ phone: '+989123456789', expiresInSeconds: 300, mode: 'test' });
    mockPhoneVerify.mockRejectedValue({ response: { data: { error: { message: 'Wrong code' } } } });
    await render(<AuthScreen />);
    await fireEvent.press(await screen.findByTestId('auth-method-phone'));
    await fireEvent.changeText(screen.getByTestId('auth-phone'), '09123456789');
    await fireEvent.press(screen.getByTestId('auth-agree'));
    await fireEvent.press(screen.getByText('Send code'));
    await fireEvent.changeText(await screen.findByTestId('auth-code'), '000000');
    await fireEvent.press(screen.getByText('Verify and sign in'));
    expect(await screen.findByText('Wrong code')).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
  });
});

describe('AuthScreen agreement', () => {
  it('requires the agreement for email sign-up and records it', async () => {
    mockRegister.mockResolvedValue({ token: 't', user: { id: 'u' } });
    await render(<AuthScreen route={{ params: { mode: 'register' } }} />);
    await fireEvent.changeText(screen.getByPlaceholderText('Email'), 'a@b.co');
    await fireEvent.changeText(screen.getByPlaceholderText('Username'), 'nova');
    await fireEvent.changeText(screen.getByPlaceholderText('Password'), 'password123');
    await fireEvent.press(screen.getByText('Create account'));
    expect(mockRegister).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('auth-agree'));
    await fireEvent.press(screen.getByText('Create account'));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledWith('a@b.co', 'nova', 'password123', true));
  });

  it('does not ask for the agreement on email sign-in', async () => {
    mockLogin.mockResolvedValue({ token: 't', user: { id: 'u' } });
    await render(<AuthScreen />);
    expect(screen.queryByTestId('auth-agree')).toBeNull();
  });

  it('opens the web Privacy Policy, User Agreement and Terms pages', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<AuthScreen route={{ params: { mode: 'register' } }} />);
    await fireEvent.press(screen.getByTestId('auth-privacy'));
    await fireEvent.press(screen.getByTestId('auth-terms'));
    await fireEvent.press(screen.getByTestId('auth-agreement'));
    expect(open).toHaveBeenCalledWith('https://sina.example/user-agreement');
    expect(screen.getByText('User Agreement')).toBeTruthy();
    expect(open).toHaveBeenCalledWith('https://sina.example/privacy');
    expect(open).toHaveBeenCalledWith('https://sina.example/terms');
    open.mockRestore();
  });

  it('reads correctly in Persian', async () => {
    await i18n.changeLanguage('fa');
    await render(<AuthScreen route={{ params: { mode: 'register' } }} />);
    expect(screen.getByText(/را خوانده‌ام و می‌پذیرم/)).toBeTruthy();
    await fireEvent.press(await screen.findByTestId('auth-method-phone'));
    expect(screen.getByText('ارسال کد')).toBeTruthy();
  });
});
