const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Distributed Event System API',
      version: '1.0.0',
      description: 'A durable distributed event system with publish/subscribe, event replay, and dead-letter queue support',
      contact: {
        name: 'API Support'
      }
    },
    servers: [
      {
        url: 'http://localhost:3000',
        description: 'Development server'
      }
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'x-api-key',
          description: 'API key for authentication'
        }
      },
      schemas: {
        Event: {
          type: 'object',
          properties: {
            id: {
              type: 'integer',
              description: 'Event ID'
            },
            eventType: {
              type: 'string',
              description: 'Type of event'
            },
            eventData: {
              type: 'object',
              description: 'Event payload data'
            },
            createdAt: {
              type: 'string',
              format: 'date-time',
              description: 'When the event was created'
            },
            expiresAt: {
              type: 'string',
              format: 'date-time',
              description: 'When the event expires'
            },
            traceId: {
              type: 'string',
              description: 'Trace ID for distributed tracing'
            }
          }
        },
        Subscriber: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'Unique subscriber ID'
            },
            name: {
              type: 'string',
              description: 'Subscriber name'
            },
            description: {
              type: 'string',
              description: 'Subscriber description'
            },
            webhookUrl: {
              type: 'string',
              description: 'Optional webhook URL'
            },
            isActive: {
              type: 'boolean',
              description: 'Whether subscriber is active'
            },
            maxRetries: {
              type: 'integer',
              description: 'Maximum retry attempts'
            },
            retryBackoffMs: {
              type: 'integer',
              description: 'Retry backoff delay in milliseconds'
            },
            createdAt: {
              type: 'string',
              format: 'date-time'
            },
            updatedAt: {
              type: 'string',
              format: 'date-time'
            }
          }
        },
        DeadLetterEvent: {
          type: 'object',
          properties: {
            id: {
              type: 'integer'
            },
            subscriberId: {
              type: 'string'
            },
            eventId: {
              type: 'integer'
            },
            eventType: {
              type: 'string'
            },
            eventData: {
              type: 'object'
            },
            error: {
              type: 'string'
            },
            retryCount: {
              type: 'integer'
            },
            createdAt: {
              type: 'string',
              format: 'date-time'
            },
            processedAt: {
              type: 'string',
              format: 'date-time',
              nullable: true
            }
          }
        },
        AuditLog: {
          type: 'object',
          properties: {
            id: {
              type: 'integer'
            },
            eventId: {
              type: 'integer',
              nullable: true
            },
            subscriberId: {
              type: 'string',
              nullable: true
            },
            action: {
              type: 'string'
            },
            status: {
              type: 'string'
            },
            details: {
              type: 'object',
              nullable: true
            },
            createdAt: {
              type: 'string',
              format: 'date-time'
            }
          }
        },
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'string'
            },
            message: {
              type: 'string'
            }
          }
        }
      }
    },
    security: [
      {
        ApiKeyAuth: []
      }
    ]
  },
  apis: ['./src/publisher/server.js', './src/docs/*.js']
};

const specs = swaggerJsdoc(options);

module.exports = specs;

