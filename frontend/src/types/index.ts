export interface User {
  id: string;
  email: string;
  username: string;
  role: 'user' | 'admin' | 'moderator';
  preferences: { language: 'en' | 'fa'; theme: 'light' | 'dark' };
}

export interface Job {
  id: string;
  type: string;
  status: 'pending' | 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  priority: 'low' | 'normal' | 'high';
  input: Record<string, any>;
  output?: Record<string, any>;
  result?: {
    contentUrl: string;
    format: string;
    size?: number;
    duration?: number;
    metadata?: Record<string, any>;
  };
  error?: { code: string; message: string; details?: Record<string, any> };
  progress?: { percentage: number; stage: string; details?: Record<string, any> };
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  _id?: string;
  name: string;
  type: string;
  description?: string;
  assets: string[];
  jobs: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Content {
  id: string;
  type: string;
  name: string;
  url: string;
  size: number;
  createdAt: string;
}

export interface APIResponse<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
  timestamp: string;
  requestId: string;
}

export interface AuthProviders {
  email: boolean;
  google: { clientId: string } | null;
  /** Phone one-time-code sign-in: `test` mode returns the code (no SMS gateway yet). */
  phone: { mode: 'test' | 'live' } | null;
}

export interface TtsVoice {
  id: string;
  name: string;
  provider: string;
  language: string;
  locale?: string;
  quality?: string;
  enabled: boolean;
  default?: boolean;
  optIn?: string;
}

export interface Asset3DCapabilities {
  procedural: { enabled: boolean; provider?: string; license?: string };
  gpuWorker: { enabled: boolean; healthy: boolean; reason?: string; license?: string };
  output?: { format: string; mime: string; units: string; upAxis: string };
}
