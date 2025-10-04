#!/usr/bin/env node

/**
 * Cleanup script for removing old events from the database
 * Usage: node scripts/cleanup-events.js [days]
 * Example: node scripts/cleanup-events.js 30
 */

require('dotenv').config();
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const { cleanupOldEvents, getEventCount } = require('../src/utils/eventReplay');

const RETENTION_DAYS = parseInt(process.argv[2]) || 30;

async function main() {
  console.log('===========================');
  console.log('Event Cleanup Script');
  console.log('===========================');
  console.log(`Retention period: ${RETENTION_DAYS} days`);
  console.log('');

  try {
    // Connect to database
    await connectDatabase();

    // Get current event count
    const totalEvents = await getEventCount(365); // Count all events from last year
    console.log(`Total events in database: ${totalEvents}`);

    // Get events that will be kept
    const eventsToKeep = await getEventCount(RETENTION_DAYS);
    console.log(`Events within retention period: ${eventsToKeep}`);
    console.log(`Events to be deleted: ${totalEvents - eventsToKeep}`);
    console.log('');

    // Perform cleanup
    console.log('Starting cleanup...');
    const deletedCount = await cleanupOldEvents(RETENTION_DAYS);
    
    console.log('');
    console.log('===========================');
    console.log(`Cleanup completed successfully`);
    console.log(`Total events deleted: ${deletedCount}`);
    console.log('===========================');

  } catch (error) {
    console.error('===========================');
    console.error('Cleanup failed:', error.message);
    console.error('===========================');
    process.exit(1);
  } finally {
    await disconnectDatabase();
    process.exit(0);
  }
}

main(); 