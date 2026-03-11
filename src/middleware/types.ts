export type AppErrorLike = Error & {
  statusCode?: number;
  details?: unknown;
};

export type ErrorResponsePayload = {
  success: false;
  message: string;
  details?: unknown;
};

export type LoggedRequest = {
  log?: {
    error: (obj: unknown, msg: string) => void;
  };
  originalUrl: string;
  method: string;
};
