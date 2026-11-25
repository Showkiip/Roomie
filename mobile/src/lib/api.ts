export type Apartment = {
  id: string;
  name: string;
  inviteCode: string;
  currency: string;
  createdAt: string;
};

export type Member = { id: string; apartmentId: string; displayName: string; createdAt: string; pending?: boolean };
export type ShoppingPriority = 'high' | 'normal' | 'low';
export type ShoppingItem = {
  id: string;
  apartmentId: string;
  name: string;
  purchased: boolean;
  purchasedBy: string | null;
  purchasedAt: string | null;
  priority: ShoppingPriority;
  listId: string;
  quantity: string;
  notes: string;
  version: number;
  sortOrder: number;
  createdBy: string;
  createdAt: string;
};
export type Session = { apartment: Apartment; member: Member };
export type SessionResponse = Session & { token: string; expiresAt: string };
export type RequestOptions = { token?: string; method?: string; body?: unknown; timeoutMs?: number };

export class ApiError extends Error {
  // suggestions: free alternatives when a name is already taken.
  constructor(public status: number, message: string, public suggestions: string[] = []) {
    super(message);
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const baseUrl = process.env.EXPO_PUBLIC_API_URL || (__DEV__ ? 'http://localhost:3000' : undefined);
  if (!baseUrl) throw new ApiError(0, 'Roomie is not connected yet. Please check the server setup.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    if (response.status === 204) return undefined as T;
    const body = await response.json();
    if (!response.ok) throw new ApiError(response.status, body.error ?? 'Roomie could not complete this request.', Array.isArray(body.suggestions) ? body.suggestions.filter((s: unknown) => typeof s === 'string') : []);
    return body as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, 'We could not reach Roomie. Check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }
}
