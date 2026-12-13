export type Platform = 'youtube' | 'instagram' | 'tiktok';
export type AuthFlow = 'google_oauth' | 'youtube_api_key' | 'facebook_login' | 'instagram_login' | 'tiktok_oauth';
export type FetchFn = typeof fetch;

export interface Env {
  TOKEN_ENCRYPTION_KEY: string;
  YOUTUBE_CLIENT_ID?: string;
  YOUTUBE_CLIENT_SECRET?: string;
  YOUTUBE_API_KEY?: string;
  META_APP_ID?: string;
  META_APP_SECRET?: string;
  TIKTOK_CLIENT_KEY?: string;
  TIKTOK_CLIENT_SECRET?: string;
  GRAPH_API_VERSION?: string;
}

/** Credencial já descriptografada, só em memória durante a execução. */
export interface Credential {
  authFlow: AuthFlow;
  accessToken: string | null;
  refreshToken: string | null;
  accessExpiresAt: string | null;
  refreshExpiresAt: string | null;
  scopes: string[];
  /** App OAuth próprio da conta (o PC guarda um por canal); se ausente, usa os secrets globais. */
  clientId: string | null;
  clientSecret: string | null;
  extra: Record<string, unknown>;
  lastRefreshedAt: string | null;
  /** true quando algo mudou (token renovado, id descoberto) e precisa ser salvo. */
  dirty: boolean;
}

export interface Account {
  id: string;
  channelId: string;
  channelName: string;
  platform: Platform;
  handle: string | null;
  accountName: string | null;
  credential: Credential | null;
}

export interface ContentItem {
  externalId: string;
  title: string;
  url: string | null;
  publishedAt: string | null;
  views: number | null;
  likes: number;
  comments: number;
  shares: number | null;
}

export interface CollectResult {
  externalId: string;
  accountName: string | null;
  handle: string | null;
  followers: number;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  posts: number;
  contents: ContentItem[];
  note?: string;
}

export interface PlatformAdapter {
  /** Renova o token se estiver perto de expirar. Retorna true se renovou. */
  ensureFresh(cred: Credential, env: Env, f: FetchFn, now: Date): Promise<boolean>;
  /** Tenta renovar depois de um 401. Retorna false se não há como renovar. */
  forceRefresh(cred: Credential, env: Env, f: FetchFn, now: Date): Promise<boolean>;
  collect(account: Account, cred: Credential, env: Env, f: FetchFn): Promise<CollectResult>;
}
