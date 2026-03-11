export interface LoginRequestBody {
  forceNewSession?: boolean;
}

export interface LoginRequestQuery {
  forceNewSession?: string;
}

export interface LoginResponseData {
  status: string;
  authenticated: boolean;
  ready: boolean;
  qrAvailable: boolean;
  qr?: {
    image: string;
    generatedAt: string | null;
  };
}

export interface SendMessageRequestBody {
  phoneNumber: string;
  message: string;
}

export interface SendMessageResponseData {
  messageId: string | null;
  to: string;
  queuedAt: string;
  sentAt: string;
}
