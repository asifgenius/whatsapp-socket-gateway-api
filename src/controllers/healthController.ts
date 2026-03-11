const whatsappService = require('../services/whatsappService');

exports.getHealth = async (_req, res) => {
  const state = whatsappService.getPublicState();
  const httpStatus = state.ready ? 200 : 503;

  res.status(httpStatus).json({
    success: state.ready,
    data: {
      status: state.ready ? 'ok' : 'degraded',
      whatsapp: state
    }
  });
};
