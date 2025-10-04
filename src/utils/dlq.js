const { prisma } = require('../config/database');
const { logAudit } = require('./audit');

/**
 * Send event to Dead Letter Queue
 * @param {Object} params
 * @param {string} params.subscriberId - Subscriber ID
 * @param {number} params.eventId - Event ID
 * @param {string} params.eventType - Event type
 * @param {Object} params.eventData - Event data
 * @param {Error} params.error - Error that occurred
 * @param {number} params.retryCount - Number of retries attempted
 */
async function sendToDeadLetterQueue({ subscriberId, eventId, eventType, eventData, error, retryCount }) {
  try {
    // Skip DLQ if eventId is invalid (event might not be in DB yet)
    if (!eventId || eventId === 0) {
      console.error(`Cannot send to DLQ: invalid eventId (${eventId}) for ${eventType}`);
      return null;
    }

    const dlqEvent = await prisma.deadLetterEvent.create({
      data: {
        subscriberId,
        eventId,
        eventType,
        eventData: JSON.stringify(eventData),
        error: error.message || error.toString(),
        retryCount
      }
    });

    // Log to audit
    await logAudit({
      eventId,
      subscriberId,
      action: 'EVENT_TO_DLQ',
      status: 'failure',
      details: {
        error: error.message,
        retryCount,
        dlqId: dlqEvent.id
      }
    });

    console.log(`Event ${eventId} sent to DLQ for subscriber ${subscriberId} after ${retryCount} retries`);
    
    return dlqEvent;
  } catch (dlqError) {
    console.error('Failed to send event to DLQ:', dlqError.message);
    throw dlqError;
  }
}

/**
 * Get DLQ events for a subscriber
 * @param {string} subscriberId - Subscriber ID
 * @param {Object} options - Query options
 */
async function getDeadLetterEvents(subscriberId, options = {}) {
  const {
    limit = 50,
    offset = 0,
    includeProcessed = false
  } = options;

  const where = { subscriberId };
  
  if (!includeProcessed) {
    where.processedAt = null;
  }

  return await prisma.deadLetterEvent.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit,
    skip: offset,
    include: {
      event: {
        select: { eventType: true, createdAt: true }
      }
    }
  });
}

/**
 * Retry a DLQ event
 * @param {number} dlqId - DLQ event ID
 * @param {Function} processFn - Function to process the event
 */
async function retryDeadLetterEvent(dlqId, processFn) {
  const dlqEvent = await prisma.deadLetterEvent.findUnique({
    where: { id: dlqId },
    include: { event: true }
  });

  if (!dlqEvent) {
    throw new Error(`DLQ event ${dlqId} not found`);
  }

  if (dlqEvent.processedAt) {
    throw new Error(`DLQ event ${dlqId} already processed`);
  }

  try {
    // Parse event data
    const eventData = JSON.parse(dlqEvent.eventData);
    
    // Try to process
    await processFn({
      event: dlqEvent.eventType,
      data: eventData,
      timestamp: dlqEvent.event.createdAt.toISOString(),
      eventId: dlqEvent.eventId
    });

    // Mark as processed
    await prisma.deadLetterEvent.update({
      where: { id: dlqId },
      data: { processedAt: new Date() }
    });

    await logAudit({
      eventId: dlqEvent.eventId,
      subscriberId: dlqEvent.subscriberId,
      action: 'DLQ_EVENT_REPROCESSED',
      status: 'success',
      details: { dlqId }
    });

    console.log(`Successfully reprocessed DLQ event ${dlqId}`);
    return true;
  } catch (error) {
    await logAudit({
      eventId: dlqEvent.eventId,
      subscriberId: dlqEvent.subscriberId,
      action: 'DLQ_EVENT_REPROCESS_FAILED',
      status: 'failure',
      details: { dlqId, error: error.message }
    });

    throw error;
  }
}

/**
 * Clear processed DLQ events older than N days
 * @param {number} days - Days to retain
 */
async function cleanupProcessedDLQ(days = 30) {
  const dateThreshold = new Date();
  dateThreshold.setDate(dateThreshold.getDate() - days);

  const result = await prisma.deadLetterEvent.deleteMany({
    where: {
      processedAt: {
        lt: dateThreshold,
        not: null
      }
    }
  });

  console.log(`Cleaned up ${result.count} processed DLQ events`);
  return result.count;
}

module.exports = {
  sendToDeadLetterQueue,
  getDeadLetterEvents,
  retryDeadLetterEvent,
  cleanupProcessedDLQ
};

