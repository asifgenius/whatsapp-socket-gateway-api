import swaggerJSDoc from 'swagger-jsdoc';

const apiPrefix = process.env.API_PREFIX || '/api/v1';

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'WhatsApp Backend API',
      version: '1.0.0',
      description: 'REST API for WhatsApp integration with QR auth and Socket.IO updates.',
    },
    tags: [
      { name: 'System', description: 'Liveness and health endpoints' },
      { name: 'Messages', description: 'Message delivery endpoints' },
      { name: 'WhatsApp', description: 'WhatsApp session management endpoints' },
    ],
    components: {
      schemas: {
        SendMessageRequest: {
          type: 'object',
          required: ['phoneNumber', 'message'],
          properties: {
            phoneNumber: {
              type: 'string',
              example: '8801555123456',
            },
            message: {
              type: 'string',
              minLength: 1,
              maxLength: 4096,
              example: 'Hello from API',
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Request validation failed.' },
            details: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  message: { type: 'string', example: 'Too small: expected string to have >=1 characters' },
                  path: {
                    type: 'array',
                    items: { oneOf: [{ type: 'string' }, { type: 'integer' }] },
                    example: ['phoneNumber'],
                  },
                },
              },
            },
          },
        },
      },
    },
    paths: {
      '/': {
        get: {
          tags: ['System'],
          summary: 'API liveness check',
          responses: {
            200: {
              description: 'API is running',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'WhatsApp is running.' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/health': {
        get: {
          tags: ['System'],
          summary: 'Service health status',
          responses: {
            200: { description: 'Service healthy' },
            503: { description: 'Service degraded' },
          },
        },
      },
      [`${apiPrefix}/messages`]: {
        post: {
          tags: ['Messages'],
          summary: 'Send WhatsApp message',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/SendMessageRequest' },
              },
            },
          },
          responses: {
            200: {
              description: 'Message sent',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      message: { type: 'string', example: 'Message sent successfully.' },
                      data: {
                        type: 'object',
                        properties: {
                          messageId: { type: 'string', nullable: true, example: 'wamid.123' },
                          to: { type: 'string', example: '8801555123456@c.us' },
                          queuedAt: { type: 'string', format: 'date-time' },
                          sentAt: { type: 'string', format: 'date-time' },
                        },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: 'Validation failed',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/ErrorResponse' },
                },
              },
            },
            429: { description: 'Rate limit or queue limit reached' },
            503: { description: 'WhatsApp session not ready' },
          },
        },
      },
      [`${apiPrefix}/auth/login`]: {
        post: {
          tags: ['WhatsApp'],
          summary: 'Initialize WhatsApp login flow',
          parameters: [
            {
              in: 'query',
              name: 'forceNewSession',
              schema: { type: 'boolean' },
              description: 'Reset existing WhatsApp session before login flow',
            },
          ],
          responses: {
            200: { description: 'Login flow initialized' },
          },
        },
      },
      [`${apiPrefix}/auth/status`]: {
        get: {
          tags: ['WhatsApp'],
          summary: 'Get current WhatsApp session status',
          responses: {
            200: { description: 'Current status payload' },
          },
        },
      },
      [`${apiPrefix}/auth/qr`]: {
        get: {
          tags: ['WhatsApp'],
          summary: 'Get current QR code',
          parameters: [
            {
              in: 'query',
              name: 'format',
              schema: { type: 'string', enum: ['png'] },
              description: 'Use png to receive raw image bytes',
            },
          ],
          responses: {
            200: { description: 'QR payload or png image' },
            404: { description: 'QR not available' },
            409: { description: 'Session already authenticated' },
          },
        },
      },
    },
  },
  apis: [],
};

const swaggerDocument = swaggerJSDoc(options);

export default swaggerDocument;
