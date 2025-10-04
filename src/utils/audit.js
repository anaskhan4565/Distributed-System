const { prisma } = require('../config/database');

/**
 * Log audit event
 * @param {Object} data - Audit log data
 * @param {number} data.eventId - Event ID
 * @param {string} data.subscriberId - Subscriber ID
 * @param {string} data.action - Action performed
 * @param {string} data.status - Status (success, failure, retry)
 * @param {string} data.details - Additional details
 */
async function logAudit({ eventId, subscriberId, action, status, details }) {
  try {
    await prisma.auditLog.create({
      data: {
        eventId: eventId || null,
        subscriberId: subscriberId || null,
        action,
        status,
        details: details ? JSON.stringify(details) : null
      }
    });
  } catch (error) {
    console.error('Failed to log audit entry:', error.message);
    // Don't throw - audit logging should not break the main flow
  }
}

/**
 * Get audit logs with filters
 */
async function getAuditLogs({  
  eventId,
  subscriberId,
  action,
  status,
  startDate,
  endDate,
  limit = 100,
  offset = 0
}) {
  const where = {};
  
  if (eventId) where.eventId = eventId;
  if (subscriberId) where.subscriberId = subscriberId;
  if (action) where.action = action;
  if (status) where.status = status;
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = new Date(startDate);
    if (endDate) where.createdAt.lte = new Date(endDate);
  }

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: limit,
    skip: offset,
    include: {
      event: { select: { eventType: true } },
      subscriber: { select: { name: true } }
    }
  });

  return logs;
}

module.exports = {
  logAudit,
  getAuditLogs
};

