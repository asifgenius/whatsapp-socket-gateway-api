import type { Request, Response } from 'express';
import type { LoginResponseData } from './types';

import AppError from '../errors/AppError';

const whatsappService = require('../services/whatsappService');

exports.login = async (req: Request, res: Response) => {
  const forceNewSession =
    req.body?.forceNewSession === true || req.query.forceNewSession === 'true';

  if (forceNewSession) {
    await whatsappService.resetSession();
  }

  await whatsappService.init();
  await whatsappService.waitForLoginOutcome();

  const state = whatsappService.getPublicState();
  const data: LoginResponseData = {
    status: state.status,
    authenticated: state.authenticated,
    ready: state.ready,
    qrAvailable: state.qrAvailable,
  };

  if (state.currentQrImage) {
    data.qr = {
      image: state.currentQrImage,
      generatedAt: state.lastQrAt,
    };
  }
  res.status(200).json({
    success: true,
    message: forceNewSession
      ? 'WhatsApp session reset. New login flow initialized.'
      : 'WhatsApp login flow initialized.',
    data,
  });
};

exports.getStatus = async (_req: Request, res: Response) => {
  const { currentQrImage: _currentQrImage, ...status } = whatsappService.getPublicState();

  res.status(200).json({
    success: true,
    data: status,
  });
};

exports.getQr = async (req: Request, res: Response) => {
  const currentState = whatsappService.getPublicState();

  if (currentState.status === 'idle') {
    await whatsappService.init();
  }

  if (!whatsappService.getPublicState().qrAvailable) {
    await whatsappService.waitForQr();
  }

  const state = whatsappService.getPublicState();
  if (!state.qrAvailable && (state.ready || state.authenticated)) {
    throw new AppError('QR not available because the WhatsApp session is already authenticated.', 409);
  }

  if (req.query.format === 'png') {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(whatsappService.getQrImageBuffer());
    return;
  }

  res.status(200).json({
    success: true,
    data: whatsappService.getQrPayload(),
  });
};
