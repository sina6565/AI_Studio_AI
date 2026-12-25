/**
 * Minimal client for the free Telegram Bot API (https://core.telegram.org/bots/api).
 * Only the four methods the channel discount needs: getMe, getUpdates,
 * getChatMember, sendMessage. The token never appears in logs or errors.
 */
import axios from 'axios';
import { getTelegramConfig } from './config';

export class TelegramApiError extends Error {
  constructor(public method: string, public status: number, public description: string, public errorCode?: number) {
    super(`Telegram ${method} failed (${errorCode ?? status}): ${description}`);
    this.name = 'TelegramApiError';
  }
}

export interface TelegramUser { id: number; is_bot?: boolean; username?: string; first_name?: string }
export interface TelegramMessage { message_id: number; from?: TelegramUser; chat: { id: number; type: string }; text?: string }
export interface TelegramUpdate { update_id: number; message?: TelegramMessage }
export interface ChatMember { status: 'creator' | 'administrator' | 'member' | 'restricted' | 'left' | 'kicked'; is_member?: boolean; user?: TelegramUser }

export async function callTelegram<T>(method: string, params: Record<string, unknown>): Promise<T> {
  const cfg = getTelegramConfig();
  if (!cfg.botToken) throw new TelegramApiError(method, 0, 'bot token not configured');
  let res;
  try {
    res = await axios.post(`${cfg.apiBase}/bot${cfg.botToken}/${method}`, params, {
      timeout: cfg.timeoutMs,
      headers: { 'Content-Type': 'application/json' },
      validateStatus: () => true,
    });
  } catch (error) {
    // Network error: never echo the URL (it contains the token).
    throw new TelegramApiError(method, 0, (error as { code?: string }).code || 'network error');
  }
  const body = res.data as { ok?: boolean; result?: T; description?: string; error_code?: number } | undefined;
  if (!body || body.ok !== true) {
    throw new TelegramApiError(method, res.status, String(body?.description || 'unexpected response').slice(0, 200), body?.error_code);
  }
  return body.result as T;
}

/** Statuses that count as "joined the channel". */
export function isChannelMember(member: ChatMember | null | undefined): boolean {
  if (!member) return false;
  if (member.status === 'creator' || member.status === 'administrator' || member.status === 'member') return true;
  return member.status === 'restricted' && member.is_member === true;
}

export const telegram = {
  getMe: () => callTelegram<TelegramUser>('getMe', {}),
  getUpdates: (offset?: number) => callTelegram<TelegramUpdate[]>('getUpdates', { ...(offset ? { offset } : {}), timeout: 0, limit: 100, allowed_updates: ['message'] }),
  getChatMember: (chatId: string, userId: number | string) => callTelegram<ChatMember>('getChatMember', { chat_id: chatId, user_id: Number(userId) }),
  sendMessage: (chatId: number | string, text: string) => callTelegram<unknown>('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true }),
};
