/**
 * What an upstream API answered when it refused a request. The SDK throws that
 * JSON body as it is, so it is not an Error. Blink names its reason `message`,
 * the price API `msg`.
 */
export type UpstreamRejection = { code?: unknown; message?: unknown; msg?: unknown };

export function upstreamRejection(error: unknown): UpstreamRejection | undefined {
  return typeof error === 'object' && error !== null && !(error instanceof Error)
    ? error as UpstreamRejection
    : undefined;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  const rejection = upstreamRejection(error);
  if (typeof rejection?.message === 'string') {
    return rejection.message;
  }
  return typeof rejection?.msg === 'string' ? rejection.msg : 'Unknown error';
}
