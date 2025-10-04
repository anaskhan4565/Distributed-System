require('dotenv').config();
const express = require('express');
const swaggerUi = require('swagger-ui-express');
const swaggerSpecs = require('../config/swagger');
const { connectDatabase, prisma, disconnectDatabase } = require('../config/database');
const { connectRabbitMQ, publishEvent, closeRabbitMQ } = require('../config/rabbitmq');
const { authenticateApiKey } = require('../middleware/auth');
const { logAudit, getAuditLogs } = require('../utils/audit');
const { 
  registerSubscriber, 
  unregisterSubscriber, 
  reactivateSubscriber,
  getSubscriber,
  listSubscribers,
  updateSubscriber
} = require('../utils/subscriberManager');
const {  
  getDeadLetterEvents,
  retryDeadLetterEvent
} = require('../utils/dlq');

const app = express();
const PORT = process.env.PUBLISHER_PORT || 3000;
const EVENT_TTL_DAYS = parseInt(process.env.EVENT_TTL_DAYS) || 7;

// Middleware
app.use(express.json());

// Swagger documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpecs));

// Health check endpoint (no auth required)
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'publisher', ttl_days: EVENT_TTL_DAYS });
});

// ===========================
// EVENT ENDPOINTS
// ===========================

// Publish event endpoint (secured with API key) - primary endpoint
app.post('/publish', authenticateApiKey, async (req, res) => {
  try {
    const { event, data, ttl } = req.body;
    const traceId = req.headers['x-trace-id'] || `trace-${Date.now()}`;

    // Validate request
    if (!event) {
      return res.status(400).json({ 
        error: 'Bad Request', 
        message: 'Event type is required' 
      });
    }

    if (!data) {
      return res.status(400).json({ 
        error: 'Bad Request', 
        message: 'Event data is required' 
      });
    }

    // Calculate expiration time
    let expiresAt = null;
    if (ttl) {
      expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + parseInt(ttl));
    } else {
      expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + EVENT_TTL_DAYS);
    }

    // Store event in PostgreSQL
    const storedEvent = await prisma.event.create({
      data: {
        eventType: event,
        eventData: JSON.stringify(data),
        expiresAt,
        publishedBy: req.headers['x-publisher-id'] || 'unknown',
        traceId
      }
    });

    // Publish event to RabbitMQ
    await publishEvent(event, data, storedEvent.id);

    // Audit log
    await logAudit({
      eventId: storedEvent.id,
      action: 'EVENT_PUBLISHED',
      status: 'success',
      details: { eventType: event, traceId }
    });

    console.log(`Event published: ${event} (ID: ${storedEvent.id}, TraceID: ${traceId})`);

    res.status(200).json({
      success: true,
      message: 'Event published successfully',
      eventId: storedEvent.id,
      eventType: event,
      timestamp: storedEvent.createdAt,
      expiresAt: storedEvent.expiresAt,
      traceId
    });

  } catch (error) {
    console.error('Error publishing event:', error.message);
    
    await logAudit({
      action: 'EVENT_PUBLISH_FAILED',
      status: 'failure',
      details: { error: error.message }
    });

    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to publish event' 
    });
  }
});

// Trigger event endpoint (secured with API key) - legacy alias
app.post('/trigger-event', authenticateApiKey, async (req, res) => {
  try {
    const { event, data, ttl } = req.body;
    const traceId = req.headers['x-trace-id'] || `trace-${Date.now()}`;

    // Validate request
    if (!event) {
      return res.status(400).json({ 
        error: 'Bad Request', 
        message: 'Event type is required' 
      });
    }

    if (!data) {
      return res.status(400).json({ 
        error: 'Bad Request', 
        message: 'Event data is required' 
      });
    }

    // Calculate expiration time
    let expiresAt = null;
    if (ttl) {
      expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + parseInt(ttl));
    } else {
      expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + EVENT_TTL_DAYS);
    }

    // Store event in PostgreSQL
    const storedEvent = await prisma.event.create({
      data: {
        eventType: event,
        eventData: JSON.stringify(data),
        expiresAt,
        publishedBy: req.headers['x-publisher-id'] || 'unknown',
        traceId
      }
    });

    // Publish event to RabbitMQ
    await publishEvent(event, data, storedEvent.id);

    // Audit log
    await logAudit({
      eventId: storedEvent.id,
      action: 'EVENT_PUBLISHED',
      status: 'success',
      details: { eventType: event, traceId }
    });

    console.log(`Event triggered: ${event} (ID: ${storedEvent.id}, TraceID: ${traceId})`);

    res.status(200).json({
      success: true,
      message: 'Event triggered successfully',
      eventId: storedEvent.id,
      eventType: event,
      timestamp: storedEvent.createdAt,
      expiresAt: storedEvent.expiresAt,
      traceId
    });

  } catch (error) {
    console.error('Error triggering event:', error.message);
    
    await logAudit({
      action: 'EVENT_PUBLISH_FAILED',
      status: 'failure',
      details: { error: error.message }
    });

    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to trigger event' 
    });
  }
});

// Get recent events endpoint (secured with API key)
app.get('/events', authenticateApiKey, async (req, res) => {
  try {
    const { limit = 50, eventType, since } = req.query;
    
    const where = {};
    if (eventType) where.eventType = eventType;
    if (since) where.id = { gt: parseInt(since) };
    
    const events = await prisma.event.findMany({
      where,
      orderBy: { id: 'asc' },
      take: parseInt(limit)
    });

    res.json({
      success: true,
      count: events.length,
      events: events.map(e => ({
        id: e.id,
        eventType: e.eventType,
        eventData: JSON.parse(e.eventData),
        createdAt: e.createdAt,
        expiresAt: e.expiresAt,
        traceId: e.traceId
      }))
    });

  } catch (error) {
    console.error('Error fetching events:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to fetch events' 
    });
  }
});

// Event replay endpoint for subscribers (secured with API key)
app.get('/events/replay', authenticateApiKey, async (req, res) => {
  try {
    const { subscriberId, limit = 100 } = req.query;
    
    if (!subscriberId) {
      return res.status(400).json({ 
        error: 'Bad Request', 
        message: 'subscriberId query parameter is required' 
      });
    }

    // Get subscriber and their current offset
    const subscriber = await getSubscriber(subscriberId);
    if (!subscriber) {
      return res.status(404).json({ 
        error: 'Not Found', 
        message: `Subscriber ${subscriberId} not found` 
      });
    }

    const { getSubscriberOffset } = require('../utils/subscriberManager');
    const { fetchMissedEventsForSubscriber } = require('../utils/eventReplay');
    
    const offset = await getSubscriberOffset(subscriberId);
    const lastProcessedEventId = offset.lastEventId;

    // Fetch missed events
    const missedEvents = await fetchMissedEventsForSubscriber(subscriberId, lastProcessedEventId);
    
    // Limit results
    const limitedEvents = missedEvents.slice(0, parseInt(limit));

    await logAudit({
      subscriberId,
      action: 'EVENTS_REPLAY_REQUESTED',
      status: 'success',
      details: { 
        lastProcessedEventId, 
        missedEventsCount: missedEvents.length,
        returnedCount: limitedEvents.length
      }
    });

    res.json({
      success: true,
      subscriberId,
      lastProcessedEventId,
      totalMissedEvents: missedEvents.length,
      returnedCount: limitedEvents.length,
      events: limitedEvents.map(e => ({
        id: e.id,
        eventType: e.eventType,
        eventData: JSON.parse(e.eventData),
        createdAt: e.createdAt,
        expiresAt: e.expiresAt,
        traceId: e.traceId,
        publishedBy: e.publishedBy
      }))
    });

  } catch (error) {
    console.error('Error fetching replay events:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to fetch replay events' 
    });
  }
});

// ===========================
// SUBSCRIBER MANAGEMENT
// ===========================

// Register subscriber - primary endpoint
app.post('/subscribers', authenticateApiKey, async (req, res) => {
  try {
    const { id, name, description, webhookUrl, maxRetries, retryBackoffMs } = req.body;

    if (!id || !name) {
      return res.status(400).json({ 
        error: 'Bad Request', 
        message: 'Subscriber id and name are required' 
      });
    }

    const subscriber = await registerSubscriber({
      id,
      name,
      description,
      webhookUrl,
      maxRetries,
      retryBackoffMs
    });

    res.status(201).json({
      success: true,
      message: 'Subscriber registered successfully',
      subscriber
    });

  } catch (error) {
    if (error.message.includes('already exists')) {
      return res.status(409).json({ 
        error: 'Conflict', 
        message: error.message 
      });
    }

    console.error('Error registering subscriber:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to register subscriber' 
    });
  }
});

// List subscribers
app.get('/subscribers', authenticateApiKey, async (req, res) => {
  try {
    const { includeInactive, limit, offset } = req.query;

    const subscribers = await listSubscribers({
      includeInactive: includeInactive === 'true',
      limit: limit ? parseInt(limit) : 100,
      offset: offset ? parseInt(offset) : 0
    });

    res.json({
      success: true,
      count: subscribers.length,
      subscribers
    });

  } catch (error) {
    console.error('Error listing subscribers:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to list subscribers' 
    });
  }
});

// Get subscriber details
app.get('/subscribers/:id', authenticateApiKey, async (req, res) => {
  try {
    const subscriber = await getSubscriber(req.params.id);

    if (!subscriber) {
      return res.status(404).json({ 
        error: 'Not Found', 
        message: 'Subscriber not found' 
      });
    }

    res.json({
      success: true,
      subscriber
    });

  } catch (error) {
    console.error('Error getting subscriber:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to get subscriber' 
    });
  }
});

// Update subscriber
app.patch('/subscribers/:id', authenticateApiKey, async (req, res) => {
  try {
    const subscriber = await updateSubscriber(req.params.id, req.body);

    res.json({
      success: true,
      message: 'Subscriber updated successfully',
      subscriber
    });

  } catch (error) {
    console.error('Error updating subscriber:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to update subscriber' 
    });
  }
});

// Unregister subscriber
app.delete('/subscribers/:id', authenticateApiKey, async (req, res) => {
  try {
    const subscriber = await unregisterSubscriber(req.params.id);

    res.json({
      success: true,
      message: 'Subscriber unregistered successfully',
      subscriber
    });

  } catch (error) {
    console.error('Error unregister subscriber:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to unregister subscriber' 
    });
  }
});

// Reactivate subscriber
app.post('/subscribers/:id/reactivate', authenticateApiKey, async (req, res) => {
  try {
    const subscriber = await reactivateSubscriber(req.params.id);

    res.json({
      success: true,
      message: 'Subscriber reactivated successfully',
      subscriber
    });

  } catch (error) {
    console.error('Error reactivating subscriber:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to reactivate subscriber' 
    });
  }
});

// ===========================
// SUBSCRIBER ALIASES (for convenience)
// ===========================

// Register subscriber alias
app.post('/subscribe/register', authenticateApiKey, async (req, res) => {
  try {
    const { id, name, description, webhookUrl, maxRetries, retryBackoffMs } = req.body;

    if (!id || !name) {
      return res.status(400).json({ 
        error: 'Bad Request', 
        message: 'Subscriber id and name are required' 
      });
    }

    const subscriber = await registerSubscriber({
      id,
      name,
      description,
      webhookUrl,
      maxRetries,
      retryBackoffMs
    });

    res.status(201).json({
      success: true,
      message: 'Subscriber registered successfully',
      subscriber
    });

  } catch (error) {
    if (error.message.includes('already exists')) {
      return res.status(409).json({ 
        error: 'Conflict', 
        message: error.message 
      });
    }

    console.error('Error registering subscriber:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to register subscriber' 
    });
  }
});

// Unregister subscriber alias
app.delete('/subscribe/unregister/:id', authenticateApiKey, async (req, res) => {
  try {
    const subscriber = await unregisterSubscriber(req.params.id);

    res.json({
      success: true,
      message: 'Subscriber unregistered successfully',
      subscriber
    });

  } catch (error) {
    console.error('Error unregister subscriber:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to unregister subscriber' 
    });
  }
});

// ===========================
// DEAD LETTER QUEUE
// ===========================

// Get DLQ events for subscriber
app.get('/subscribers/:id/dlq', authenticateApiKey, async (req, res) => {
  try {
    const { limit, offset, includeProcessed } = req.query;

    const dlqEvents = await getDeadLetterEvents(req.params.id, {
      limit: limit ? parseInt(limit) : 50,
      offset: offset ? parseInt(offset) : 0,
      includeProcessed: includeProcessed === 'true'
    });

    res.json({
      success: true,
      count: dlqEvents.length,
      dlqEvents
    });

  } catch (error) {
    console.error('Error getting DLQ events:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to get DLQ events' 
    });
  }
});

// Retry DLQ event (requires custom processing logic)
app.post('/dlq/:dlqId/retry', authenticateApiKey, async (req, res) => {
  try {
    // This endpoint requires the subscriber to provide processing logic
    // For now, just mark it for manual review
    res.status(501).json({ 
      error: 'Not Implemented', 
      message: 'DLQ retry must be triggered by the subscriber service' 
    });

  } catch (error) {
    console.error('Error retrying DLQ event:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to retry DLQ event' 
    });
  }
});

// ===========================
// AUDIT LOGS
// ===========================

// Get audit logs
app.get('/audit-logs', authenticateApiKey, async (req, res) => {
  try {
    const { eventId, subscriberId, action, status, startDate, endDate, limit, offset } = req.query;

    const logs = await getAuditLogs({
      eventId: eventId ? parseInt(eventId) : undefined,
      subscriberId,
      action,
      status,
      startDate,
      endDate,
      limit: limit ? parseInt(limit) : 100,
      offset: offset ? parseInt(offset) : 0
    });

    res.json({
      success: true,
      count: logs.length,
      logs
    });

  } catch (error) {
    console.error('Error getting audit logs:', error.message);
    res.status(500).json({ 
      error: 'Internal Server Error', 
      message: 'Failed to get audit logs' 
    });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found', message: 'Endpoint not found' });
});

// Initialize and start server
async function startServer() {
  try {
    // Connect to database
    await connectDatabase();

    // Connect to RabbitMQ
    await connectRabbitMQ();

    // Start Express server
    app.listen(PORT, () => {
      console.log('===========================');
      console.log(`Publisher server running on port ${PORT}`);
      console.log(`Event TTL: ${EVENT_TTL_DAYS} days`);
      console.log('===========================');
    });

  } catch (error) {
    console.error('Failed to start publisher server:', error.message);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down publisher server...');
  await closeRabbitMQ();
  await disconnectDatabase();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\nShutting down publisher server...');
  await closeRabbitMQ();
  await disconnectDatabase();
  process.exit(0);
});

// Start the server
startServer();
