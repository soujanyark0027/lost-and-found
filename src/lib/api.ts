export class ApiClientError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;
  code?: string;

  constructor(
    status: number,
    message: string,
    fieldErrors?: Record<string, string>,
    code?: string
  ) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }
}

let inMemoryCsrfToken = '';

export function setCsrfToken(token: string | undefined) {
  if (token) {
    inMemoryCsrfToken = token;
  }
}

function getCookie(name: string): string {
  const prefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return '';
}

function buildSecurityHeaders(isJson = true): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'FINDIT-SPA',
  };
  const csrf = getCookie('findit_csrf') || inMemoryCsrfToken;
  if (csrf) {
    headers['X-CSRF-Token'] = csrf;
  }
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
  } = {}
): Promise<T> {
  const method = options.method || 'GET';
  const hasBody = options.body !== undefined;
  const response = await fetch(path, {
    method,
    credentials: 'include',
    headers: buildSecurityHeaders(hasBody),
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    fieldErrors?: Record<string, string>;
    code?: string;
    csrfToken?: string;
  };

  if (data.csrfToken) {
    setCsrfToken(data.csrfToken);
  }

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      data.error || 'Request could not be completed.',
      data.fieldErrors,
      data.code
    );
  }

  return data as T;
}

export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: buildSecurityHeaders(false),
    body: formData,
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    fieldErrors?: Record<string, string>;
    code?: string;
  };

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      data.error || 'Upload could not be completed.',
      data.fieldErrors,
      data.code
    );
  }

  return data as T;
}
