import type {
  CreateFuelLogInput,
  CreateMaintenanceItemInput,
  CreateMaintenanceLogInput,
  CreateOdometerResetInput,
  CreateServiceSessionInput,
  CreateVehicleInput,
  ErrorCode,
  FuelCalculationStatus,
  FuelTrendRange,
  LoginInput,
  RegisterInput,
  UpdateFuelLogInput,
  UpdateMaintenanceItemInput,
  UpdateProfileInput,
  UpdateVehicleInput,
} from '@jejakodo/shared';
import type {
  ApiErrorPayloadDto,
  AuthSessionResponse,
  CreateVehicleResponse,
  DashboardDto,
  ExpensesAnalyticsDto,
  FuelLogDto,
  FuelTrendDto,
  MaintenanceItemDto,
  MaintenanceLogDto,
  OdometerResetDto,
  PaginatedResult,
  PaginationMeta,
  RecordFuelLogResponse,
  RecordMaintenanceLogResponse,
  RecordOdometerResetResponse,
  RecordServiceSessionResponse,
  ServiceSessionDto,
  TelegramLinkTokenDto,
  TelegramStatusDto,
  UserProfileDto,
  VehicleDto,
} from './types';

export class ApiClientError extends Error {
  readonly code: ErrorCode | string;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode | string,
    statusCode: number,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function performTokenRefresh(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      if (!response.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const json = (await response.json()) as { data?: { accessToken?: string } };
      const nextToken = json.data?.accessToken ?? null;
      inMemoryAccessToken = nextToken;
      return nextToken;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function refreshSessionToken(): Promise<string | null> {
  return performTokenRefresh();
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  skipAuth?: boolean;
  skipAutoRefresh?: boolean;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  try {
    const json = (await response.json()) as { error?: ApiErrorPayloadDto };
    if (json.error) {
      return new ApiClientError(
        json.error.code,
        response.status,
        json.error.message,
        json.error.details,
      );
    }
  } catch {
    // Abaikan parse error jika respons non-JSON
  }
  return new ApiClientError(
    'INTERNAL_ERROR',
    response.status,
    `Permintaan gagal (HTTP ${response.status}).`,
  );
}

async function rawFetch(path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!opts.skipAuth && inMemoryAccessToken) {
    headers['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }

  return fetch(`/api/v1${path}`, {
    method: opts.method ?? 'GET',
    credentials: 'include',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

async function apiEnvelopeRequest<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<{ data: T; meta?: PaginationMeta }> {
  let response = await rawFetch(path, opts);

  if (response.status === 401 && !opts.skipAuth && !opts.skipAutoRefresh) {
    const nextToken = await performTokenRefresh();
    if (nextToken) {
      response = await rawFetch(path, opts);
    } else {
      unauthorizedHandler?.();
      throw await parseErrorResponse(response);
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !opts.skipAuth) {
      unauthorizedHandler?.();
    }
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return { data: undefined as T };
  }

  const json = (await response.json()) as { data: T; meta?: PaginationMeta };
  return json;
}

async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const json = await apiEnvelopeRequest<T>(path, opts);
  return json.data;
}

async function apiPaginatedRequest<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<PaginatedResult<T>> {
  const json = await apiEnvelopeRequest<T[]>(path, opts);
  return {
    items: json.data,
    meta: json.meta ?? { page: 1, limit: json.data.length, total: json.data.length },
  };
}

export const authApi = {
  async register(input: RegisterInput): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/auth/register', {
      method: 'POST',
      body: input,
      skipAuth: true,
      skipAutoRefresh: true,
    });
    setAccessToken(data.accessToken);
    return data;
  },

  async login(input: LoginInput): Promise<AuthSessionResponse> {
    const data = await apiRequest<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      body: input,
      skipAuth: true,
      skipAutoRefresh: true,
    });
    setAccessToken(data.accessToken);
    return data;
  },

  async logout(): Promise<void> {
    try {
      await apiRequest<void>('/auth/logout', {
        method: 'POST',
        skipAuth: true,
        skipAutoRefresh: true,
      });
    } finally {
      setAccessToken(null);
    }
  },
};

export const profileApi = {
  getMe(): Promise<UserProfileDto> {
    return apiRequest<UserProfileDto>('/me');
  },

  updateMe(input: UpdateProfileInput): Promise<UserProfileDto> {
    return apiRequest<UserProfileDto>('/me', {
      method: 'PATCH',
      body: input,
    });
  },

  getTelegramStatus(): Promise<TelegramStatusDto> {
    return apiRequest<TelegramStatusDto>('/me/telegram');
  },

  createTelegramLinkToken(): Promise<TelegramLinkTokenDto> {
    return apiRequest<TelegramLinkTokenDto>('/me/telegram/link-token', {
      method: 'POST',
    });
  },

  unlinkTelegram(): Promise<void> {
    return apiRequest<void>('/me/telegram', {
      method: 'DELETE',
    });
  },
};

export const vehicleApi = {
  list(includeArchived = false): Promise<VehicleDto[]> {
    const qs = includeArchived ? '?includeArchived=true' : '';
    return apiRequest<VehicleDto[]>(`/vehicles${qs}`);
  },

  get(vehicleId: string): Promise<VehicleDto> {
    return apiRequest<VehicleDto>(`/vehicles/${vehicleId}`);
  },

  create(input: CreateVehicleInput): Promise<CreateVehicleResponse> {
    return apiRequest<CreateVehicleResponse>('/vehicles', {
      method: 'POST',
      body: input,
    });
  },

  update(vehicleId: string, input: UpdateVehicleInput): Promise<VehicleDto> {
    return apiRequest<VehicleDto>(`/vehicles/${vehicleId}`, {
      method: 'PATCH',
      body: input,
    });
  },

  setDefault(vehicleId: string): Promise<VehicleDto> {
    return apiRequest<VehicleDto>(`/vehicles/${vehicleId}/set-default`, {
      method: 'POST',
    });
  },

  archive(vehicleId: string, archived: boolean): Promise<VehicleDto> {
    return apiRequest<VehicleDto>(`/vehicles/${vehicleId}/archive`, {
      method: 'POST',
      body: { archived },
    });
  },

  delete(vehicleId: string): Promise<void> {
    return apiRequest<void>(`/vehicles/${vehicleId}`, {
      method: 'DELETE',
    });
  },

  listOdometerResets(vehicleId: string): Promise<OdometerResetDto[]> {
    return apiRequest<OdometerResetDto[]>(`/vehicles/${vehicleId}/odometer-resets`);
  },

  recordOdometerReset(
    vehicleId: string,
    input: CreateOdometerResetInput,
  ): Promise<RecordOdometerResetResponse> {
    return apiRequest<RecordOdometerResetResponse>(`/vehicles/${vehicleId}/odometer-resets`, {
      method: 'POST',
      body: input,
    });
  },
};

export const fuelApi = {
  list(
    vehicleId: string,
    query: {
      page?: number;
      limit?: number;
      status?: FuelCalculationStatus;
      from?: string;
      to?: string;
    } = {},
  ): Promise<PaginatedResult<FuelLogDto>> {
    const params = new URLSearchParams();
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    if (query.status) params.set('status', query.status);
    if (query.from) params.set('from', query.from);
    if (query.to) params.set('to', query.to);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiPaginatedRequest<FuelLogDto>(`/vehicles/${vehicleId}/fuel-logs${qs}`);
  },

  create(vehicleId: string, input: CreateFuelLogInput): Promise<RecordFuelLogResponse> {
    return apiRequest<RecordFuelLogResponse>(`/vehicles/${vehicleId}/fuel-logs`, {
      method: 'POST',
      body: input,
    });
  },

  update(
    vehicleId: string,
    logId: string,
    input: UpdateFuelLogInput,
  ): Promise<RecordFuelLogResponse> {
    return apiRequest<RecordFuelLogResponse>(`/vehicles/${vehicleId}/fuel-logs/${logId}`, {
      method: 'PATCH',
      body: input,
    });
  },

  delete(
    vehicleId: string,
    logId: string,
  ): Promise<{ deletedId: string; newCurrentOdometer: number }> {
    return apiRequest<{ deletedId: string; newCurrentOdometer: number }>(
      `/vehicles/${vehicleId}/fuel-logs/${logId}`,
      {
        method: 'DELETE',
      },
    );
  },
};

export const maintenanceApi = {
  listItems(vehicleId: string, includeInactive = false): Promise<MaintenanceItemDto[]> {
    const qs = includeInactive ? '?includeInactive=true' : '';
    return apiRequest<MaintenanceItemDto[]>(`/vehicles/${vehicleId}/maintenance-items${qs}`);
  },

  createItem(
    vehicleId: string,
    input: CreateMaintenanceItemInput,
  ): Promise<MaintenanceItemDto> {
    return apiRequest<MaintenanceItemDto>(`/vehicles/${vehicleId}/maintenance-items`, {
      method: 'POST',
      body: input,
    });
  },

  updateItem(
    vehicleId: string,
    itemId: string,
    input: UpdateMaintenanceItemInput,
  ): Promise<MaintenanceItemDto> {
    return apiRequest<MaintenanceItemDto>(`/vehicles/${vehicleId}/maintenance-items/${itemId}`, {
      method: 'PATCH',
      body: input,
    });
  },

  snoozeItem(vehicleId: string, itemId: string, days = 7): Promise<MaintenanceItemDto> {
    return apiRequest<MaintenanceItemDto>(
      `/vehicles/${vehicleId}/maintenance-items/${itemId}/snooze`,
      {
        method: 'POST',
        body: { days },
      },
    );
  },

  unsnoozeItem(vehicleId: string, itemId: string): Promise<MaintenanceItemDto> {
    return apiRequest<MaintenanceItemDto>(
      `/vehicles/${vehicleId}/maintenance-items/${itemId}/snooze`,
      {
        method: 'DELETE',
      },
    );
  },

  listLogs(
    vehicleId: string,
    query: { page?: number; limit?: number; maintenanceItemId?: string } = {},
  ): Promise<PaginatedResult<MaintenanceLogDto>> {
    const params = new URLSearchParams();
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    if (query.maintenanceItemId) params.set('maintenanceItemId', query.maintenanceItemId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return apiPaginatedRequest<MaintenanceLogDto>(
      `/vehicles/${vehicleId}/maintenance-logs${qs}`,
    );
  },

  createLog(
    vehicleId: string,
    input: CreateMaintenanceLogInput,
  ): Promise<RecordMaintenanceLogResponse> {
    return apiRequest<RecordMaintenanceLogResponse>(
      `/vehicles/${vehicleId}/maintenance-logs`,
      {
        method: 'POST',
        body: input,
      },
    );
  },

  deleteLog(
    vehicleId: string,
    logId: string,
  ): Promise<{ deletedId: string; newCurrentOdometer: number }> {
    return apiRequest<{ deletedId: string; newCurrentOdometer: number }>(
      `/vehicles/${vehicleId}/maintenance-logs/${logId}`,
      {
        method: 'DELETE',
      },
    );
  },

  listSessions(vehicleId: string): Promise<ServiceSessionDto[]> {
    return apiRequest<ServiceSessionDto[]>(`/vehicles/${vehicleId}/service-sessions`);
  },

  createSession(
    vehicleId: string,
    input: CreateServiceSessionInput,
  ): Promise<RecordServiceSessionResponse> {
    return apiRequest<RecordServiceSessionResponse>(
      `/vehicles/${vehicleId}/service-sessions`,
      {
        method: 'POST',
        body: input,
      },
    );
  },
};

export const dashboardApi = {
  get(vehicleId: string): Promise<DashboardDto> {
    return apiRequest<DashboardDto>(`/vehicles/${vehicleId}/dashboard`);
  },
};

export const analyticsApi = {
  getFuelTrend(vehicleId: string, range: FuelTrendRange = '90d'): Promise<FuelTrendDto> {
    return apiRequest<FuelTrendDto>(
      `/vehicles/${vehicleId}/analytics/fuel-trend?range=${encodeURIComponent(range)}`,
    );
  },

  getExpenses(vehicleId: string, months = 6): Promise<ExpensesAnalyticsDto> {
    return apiRequest<ExpensesAnalyticsDto>(
      `/vehicles/${vehicleId}/analytics/expenses?months=${months}`,
    );
  },
};
