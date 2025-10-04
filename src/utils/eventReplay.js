const { prisma } = require('../config/database');

const EVENT_TTL_DAYS = parseInt(process.env.EVENT_TTL_DAYS) || 7;

/**
 * Fetch events from PostgreSQL for a subscriber
 * @param {string} subscriberId - Subscriber ID
 * @param {number} lastProcessedEventId - Last processed event ID (default: 0)
 * @returns {Array} - Array of events in global order
 */
async function fetchMissedEventsForSubscriber(subscriberId, lastProcessedEventId = 0) {
  try {
    const dateThreshold = new Date();
    dateThreshold.setDate(dateThreshold.getDate() - EVENT_TTL_DAYS);

    const where = {
      id: {
        gt: parseInt(lastProcessedEventId)
      },
      createdAt: {
        gte: dateThreshold
      },
      // Only fetch non-expired events
      OR: [
        { expiresAt: null },
        { expiresAt: { gt: new Date() } }
      ]
    };

    const events = await prisma.event.findMany({
      where,
      orderBy: {
        id: 'asc' // Global ordering by ID
      }
    });

    return events;
  } catch (error) {
    console.error('Error fetching missed events:', error.message);
    throw error;
  }
}

/**
 * Fetch events from PostgreSQL that were created in the last N days (legacy)
 * @param {number} days - Number of days to look back
 * @param {string} lastProcessedEventId - ID of the last processed event (optional)
 * @returns {Array} - Array of events
 */
async function fetchMissedEvents(days = EVENT_TTL_DAYS, lastProcessedEventId = null) {
  try {
    const dateThreshold = new Date();
    dateThreshold.setDate(dateThreshold.getDate() - days);

    const where = {
      createdAt: {
        gte: dateThreshold
      }
    };

    // If lastProcessedEventId is provided, only fetch events after that ID
    if (lastProcessedEventId) {
      where.id = {
        gt: parseInt(lastProcessedEventId)
      };
    }

    const events = await prisma.event.findMany({
      where,
      orderBy: {
        id: 'asc'
      }
    });

    return events;
  } catch (error) {
    console.error('Error fetching missed events:', error.message);
    throw error;
  }
}

/**
 * Get the count of events in the last N days
 * @param {number} days - Number of days to look back
 * @returns {number} - Count of events
 */
async function getEventCount(days = 30) {
  try {
    const dateThreshold = new Date();
    dateThreshold.setDate(dateThreshold.getDate() - days);

    const count = await prisma.event.count({
      where: {
        createdAt: {
          gte: dateThreshold
        }
      }
    });

    return count;
  } catch (error) {
    console.error('Error counting events:', error.message);
    throw error;
  }
}

/**
 * Cleanup old events (older than retention period)
 * @param {number} days - Retention period in days (default: from env)
 * @returns {number} - Number of deleted events
 */
async function cleanupOldEvents(days = EVENT_TTL_DAYS) {
  try {
    const dateThreshold = new Date();
    dateThreshold.setDate(dateThreshold.getDate() - days);

    const result = await prisma.event.deleteMany({
      where: {
        createdAt: {
          lt: dateThreshold
        }
      }
    });

    console.log(`Cleaned up ${result.count} old events (older than ${days} days)`);
    return result.count;
  } catch (error) {
    console.error('Error cleaning up old events:', error.message);
    throw error;
  }
}

/**
 * Cleanup expired events
 * @returns {number} - Number of deleted events
 */
async function cleanupExpiredEvents() {
  try {
    const result = await prisma.event.deleteMany({
      where: {
        expiresAt: {
          lte: new Date()
        }
      }
    });

    console.log(`Cleaned up ${result.count} expired events`);
    return result.count;
  } catch (error) {
    console.error('Error cleaning up expired events:', error.message);
    throw error;
  }
}

module.exports = {
  fetchMissedEvents,
  fetchMissedEventsForSubscriber,
  getEventCount,
  cleanupOldEvents,
  cleanupExpiredEvents
}; 