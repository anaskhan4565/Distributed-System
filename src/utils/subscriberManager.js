const { prisma } = require('../config/database');
const { logAudit } = require('./audit');

/**
 * Register a new subscriber
 * @param {Object} data - Subscriber data
 * @param {string} data.id - Unique subscriber ID
 * @param {string} data.name - Subscriber name
 * @param {string} data.description - Subscriber description
 * @param {string} data.webhookUrl - Optional webhook URL
 * @param {number} data.maxRetries - Max retry attempts
 * @param {number} data.retryBackoffMs - Retry backoff delay
 */
async function registerSubscriber(data) {
  const { id, name, description, webhookUrl, maxRetries, retryBackoffMs } = data;

  // Check if subscriber already exists
  const existing = await prisma.subscriber.findUnique({ where: { id } });
  
  if (existing) {
    throw new Error(`Subscriber ${id} already exists`);
  }

  const subscriber = await prisma.subscriber.create({
    data: {
      id,
      name,
      description,
      webhookUrl,
      maxRetries: maxRetries || 3,
      retryBackoffMs: retryBackoffMs || 1000,
      isActive: true
    }
  });

  await logAudit({
    subscriberId: id,
    action: 'SUBSCRIBER_REGISTERED',
    status: 'success',
    details: { name, description }
  });

  console.log(`Subscriber registered: ${id} (${name})`);
  return subscriber;
}

/**
 * Unregister a subscriber (soft delete - marks as inactive)
 * @param {string} subscriberId - Subscriber ID
 */
async function unregisterSubscriber(subscriberId) {
  const subscriber = await prisma.subscriber.update({
    where: { id: subscriberId },
    data: { isActive: false }
  });

  await logAudit({
    subscriberId,
    action: 'SUBSCRIBER_UNREGISTERED',
    status: 'success'
  });

  console.log(`Subscriber unregistered: ${subscriberId}`);
  return subscriber;
}

/**
 * Reactivate a subscriber
 * @param {string} subscriberId - Subscriber ID
 */
async function reactivateSubscriber(subscriberId) {
  const subscriber = await prisma.subscriber.update({
    where: { id: subscriberId },
    data: { isActive: true }
  });

  await logAudit({
    subscriberId,
    action: 'SUBSCRIBER_REACTIVATED',
    status: 'success'
  });

  console.log(`Subscriber reactivated: ${subscriberId}`);
  return subscriber;
}

/**
 * Get subscriber by ID
 * @param {string} subscriberId - Subscriber ID
 */
async function getSubscriber(subscriberId) {
  return await prisma.subscriber.findUnique({
    where: { id: subscriberId },
    include: {
      offsets: true,
      _count: {
        select: {
          deadLetterEvents: { where: { processedAt: null } }
        }
      }
    }
  });
}

/**
 * List all subscribers
 * @param {Object} options - Query options
 */
async function listSubscribers(options = {}) {
  const { includeInactive = false, limit = 100, offset = 0 } = options;

  const where = {};
  if (!includeInactive) {
    where.isActive = true;
  }

  return await prisma.subscriber.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit,
    skip: offset,
    include: {
      offsets: true,
      _count: {
        select: {
          deadLetterEvents: { where: { processedAt: null } }
        }
      }
    }
  });
}

/**
 * Update subscriber configuration
 * @param {string} subscriberId - Subscriber ID
 * @param {Object} updates - Fields to update
 */
async function updateSubscriber(subscriberId, updates) {
  const allowedFields = ['name', 'description', 'webhookUrl', 'maxRetries', 'retryBackoffMs'];
  const data = {};

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      data[field] = updates[field];
    }
  }

  const subscriber = await prisma.subscriber.update({
    where: { id: subscriberId },
    data
  });

  await logAudit({
    subscriberId,
    action: 'SUBSCRIBER_UPDATED',
    status: 'success',
    details: updates
  });

  return subscriber;
}

/**
 * Get or create subscriber offset
 * @param {string} subscriberId - Subscriber ID
 */
async function getSubscriberOffset(subscriberId) {
  let offset = await prisma.subscriberOffset.findUnique({
    where: { subscriberId }
  });

  if (!offset) {
    offset = await prisma.subscriberOffset.create({
      data: {
        subscriberId,
        lastEventId: 0
      }
    });
  }

  return offset;
}

/**
 * Update subscriber offset
 * @param {string} subscriberId - Subscriber ID
 * @param {number} lastEventId - Last processed event ID
 */
async function updateSubscriberOffset(subscriberId, lastEventId) {
  return await prisma.subscriberOffset.upsert({
    where: { subscriberId },
    update: {
      lastEventId,
      lastProcessedAt: new Date()
    },
    create: {
      subscriberId,
      lastEventId
    }
  });
}

module.exports = {
  registerSubscriber,
  unregisterSubscriber,
  reactivateSubscriber,
  getSubscriber,
  listSubscribers,
  updateSubscriber,
  getSubscriberOffset,
  updateSubscriberOffset
};

