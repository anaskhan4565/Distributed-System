require('dotenv').config();
const { connectDatabase, disconnectDatabase } = require('../config/database');
const { connectRabbitMQ, subscribeToEvents, closeRabbitMQ } = require('../config/rabbitmq');
const { fetchMissedEventsForSubscriber } = require('../utils/eventReplay');
const { 
  getSubscriber, 
  getSubscriberOffset, 
  updateSubscriberOffset 
} = require('../utils/subscriberManager');
const { retryWithBackoff } = require('../utils/retry');
const { sendToDeadLetterQueue } = require('../utils/dlq');
const { logAudit } = require('../utils/audit');

const SUBSCRIBER_ID = process.env.SUBSCRIBER_ID || 'subscriber-1';
const EVENT_REPLAY_INTERVAL_MS = parseInt(process.env.EVENT_REPLAY_INTERVAL_MS) || 300000; // 5 minutes default
const GAP_DETECTION_ENABLED = process.env.GAP_DETECTION_ENABLED !== 'false'; // Enabled by default

let subscriberConfig = null;
let currentOffset = 0;
let processing = false;
let eventBuffer = []; // Buffer for out-of-order events
let gapDetected = false;

/**
 * Process an event with retry and DLQ support
 * @param {Object} eventMessage - Event message
 * @param {boolean} fromRabbitMQ - Whether event came from RabbitMQ or replay
 * @param {boolean} skipOrderCheck - Skip order checking (used during replay)
 */
async function processEventWithRetry(eventMessage, fromRabbitMQ = true, skipOrderCheck = false) {
  const { event, data, timestamp, eventId } = eventMessage;
  
  try {
    await retryWithBackoff(
      async () => await processEvent(eventMessage),
      {
        maxAttempts: subscriberConfig?.maxRetries || 3,
        baseDelay: subscriberConfig?.retryBackoffMs || 1000,
        multiplier: parseInt(process.env.RETRY_BACKOFF_MULTIPLIER) || 2,
        onRetry: (attempt, maxAttempts, delay, error) => {
          console.log(`Retry ${attempt}/${maxAttempts} for event ${eventId} after ${delay}ms (Error: ${error.message})`);
          
          logAudit({
            eventId,
            subscriberId: SUBSCRIBER_ID,
            action: 'EVENT_RETRY',
            status: 'retry',
            details: { attempt, error: error.message, delay }
          });
        }
      }
    );

    // Successfully processed - update offset ONLY if in sequential order
    if (eventId && eventId === currentOffset + 1) {
      await updateSubscriberOffset(SUBSCRIBER_ID, eventId);
      currentOffset = eventId;
    } else if (eventId && eventId > currentOffset + 1 && !skipOrderCheck) {
      // Gap detected! This event is out of order
      console.warn(`⚠️  GAP DETECTED: Expected event ${currentOffset + 1}, received ${eventId}`);
      console.warn(`⚠️  Event ${eventId} will NOT be processed yet. Offset remains at ${currentOffset}`);
      return false; // Indicate event was not committed
    } else if (skipOrderCheck && eventId && eventId > currentOffset) {
      // During replay, we can safely update offset
      await updateSubscriberOffset(SUBSCRIBER_ID, eventId);
      currentOffset = eventId;
    }

    // Log success
    await logAudit({
      eventId,
      subscriberId: SUBSCRIBER_ID,
      action: 'EVENT_PROCESSED',
      status: 'success',
      details: { eventType: event, fromRabbitMQ }
    });

    return true; // Event successfully committed

  } catch (error) {
    // All retries failed - send to DLQ
    console.error(`Failed to process event ${eventId} after all retries:`, error.message);

    await sendToDeadLetterQueue({
      subscriberId: SUBSCRIBER_ID,
      eventId: eventId || 0,
      eventType: event,
      eventData: data,
      error,
      retryCount: subscriberConfig?.maxRetries || 3
    });

    // For DLQ events, we still need to handle offset carefully
    // Only skip if it's during replay or if we want to continue despite failures
    if (skipOrderCheck && eventId && eventId > currentOffset) {
      await updateSubscriberOffset(SUBSCRIBER_ID, eventId);
      currentOffset = eventId;
    }
    
    return false; // Event failed
  }
}

/**
 * Process an event (implement your business logic here)
 * @param {Object} eventMessage - Event message
 */
async function processEvent(eventMessage) {
  const { event, data, timestamp, eventId, replayed } = eventMessage;
  
  console.log('===========================');
  console.log(`Event received: ${event}`);
  console.log(`Event ID: ${eventId}`);
  console.log(`Data: ${JSON.stringify(data)}`);
  console.log(`Timestamp: ${timestamp}`);
  if (replayed) console.log('Source: REPLAYED from database');
  console.log('===========================');

  // Implement your custom event handlers here
  switch (event) {
    case 'my.custom.event':
      console.log(`Processing custom event: ${data.message}`);
      // Add your custom logic here (e.g., send text message, trigger workflow, etc.)
      // Simulate some processing
      await new Promise(resolve => setTimeout(resolve, 100));
      break;

    case 'user.registered':
      console.log(`New user registered: ${data.email || 'unknown'}`);
      // Add logic for user registration event
      // Example: Send welcome email, create user profile, etc.
      await new Promise(resolve => setTimeout(resolve, 100));
      break;

    case 'order.placed':
      console.log(`Order placed: Order ID ${data.orderId || 'unknown'}`);
      // Add logic for order placement event
      // Example: Process payment, send confirmation, update inventory
      await new Promise(resolve => setTimeout(resolve, 100));
      break;

    case 'test.error':
      // Test event to trigger errors for DLQ testing
      throw new Error('Simulated error for testing DLQ');

    default:
      console.log(`No specific handler for event type: ${event}`);
      break;
  }
  
  console.log(`Successfully processed event ${eventId}`);
}

/**
 * Process buffered events that are now in order after replay
 */
async function processBufferedEvents() {
  if (eventBuffer.length === 0) {
    return;
  }

  console.log(`Processing ${eventBuffer.length} buffered events...`);
  
  // Sort buffer by eventId
  eventBuffer.sort((a, b) => a.eventId - b.eventId);
  
  const processedIds = [];
  
  for (const bufferedEvent of eventBuffer) {
    if (bufferedEvent.eventId === currentOffset + 1) {
      console.log(`Processing buffered event ${bufferedEvent.eventId}`);
      const success = await processEventWithRetry(bufferedEvent, true, true);
      if (success) {
        processedIds.push(bufferedEvent.eventId);
      }
    } else if (bufferedEvent.eventId <= currentOffset) {
      // Already processed during replay
      console.log(`Buffered event ${bufferedEvent.eventId} already processed, removing from buffer`);
      processedIds.push(bufferedEvent.eventId);
    } else {
      // Still a gap, keep in buffer
      break;
    }
  }
  
  // Remove processed events from buffer
  eventBuffer = eventBuffer.filter(e => !processedIds.includes(e.eventId));
  
  if (eventBuffer.length > 0) {
    console.log(`${eventBuffer.length} events still buffered (gaps remain)`);
  } else {
    console.log('All buffered events processed successfully');
  }
}

/**
 * Handle incoming event with gap detection
 * @param {Object} eventMessage - Event message from RabbitMQ
 */
async function handleIncomingEvent(eventMessage) {
  const { eventId } = eventMessage;
  
  if (!GAP_DETECTION_ENABLED) {
    // Legacy behavior: process immediately without order checking
    await processEventWithRetry(eventMessage, true, true);
    return;
  }
  
  // Check if this is the next expected event
  if (eventId === currentOffset + 1) {
    // Perfect! This is in order
    const success = await processEventWithRetry(eventMessage, true, false);
    
    if (success) {
      // After processing, check if we can process any buffered events
      await processBufferedEvents();
    }
    
  } else if (eventId > currentOffset + 1) {
    // Gap detected! We're missing events
    console.warn(`⚠️  GAP DETECTED: Expected event ${currentOffset + 1}, received ${eventId}`);
    console.warn(`⚠️  Missing events: ${currentOffset + 1} to ${eventId - 1}`);
    
    // Buffer this out-of-order event
    eventBuffer.push(eventMessage);
    console.log(`Event ${eventId} buffered. Buffer size: ${eventBuffer.length}`);
    
    // Trigger immediate replay if not already triggered
    if (!gapDetected && !processing) {
      gapDetected = true;
      console.log('🚨 Triggering immediate replay to fill gap...');
      
      // Don't await - let replay happen in background
      setImmediate(() => replayMissedEvents(true));
    }
    
  } else {
    // eventId <= currentOffset - already processed (duplicate)
    console.log(`Duplicate event ${eventId} received (already processed). Ignoring.`);
    
    await logAudit({
      eventId,
      subscriberId: SUBSCRIBER_ID,
      action: 'EVENT_DUPLICATE',
      status: 'ignored',
      details: { currentOffset, reason: 'Already processed' }
    });
  }
}

/**
 * Replay missed events from PostgreSQL
 * @param {boolean} immediate - If true, triggered by gap detection (high priority)
 */
async function replayMissedEvents(immediate = false) {
  if (processing) {
    console.log('Replay already in progress, skipping...');
    return;
  }

  processing = true;

  try {
    if (immediate) {
      console.log('🚨 IMMEDIATE REPLAY TRIGGERED (Gap detected)');
    }
    console.log('===========================');
    console.log('Checking for missed events...');
    console.log(`Current offset: ${currentOffset}`);
    
    const missedEvents = await fetchMissedEventsForSubscriber(SUBSCRIBER_ID, currentOffset);
    
    if (missedEvents.length > 0) {
      console.log(`Found ${missedEvents.length} missed events. Replaying in order...`);
      
      for (const event of missedEvents) {
        try {
          const eventMessage = {
            event: event.eventType,
            data: JSON.parse(event.eventData),
            timestamp: event.createdAt.toISOString(),
            eventId: event.id,
            replayed: true
          };
          
          // Process with skipOrderCheck = true during replay
          await processEventWithRetry(eventMessage, false, true);
          
        } catch (error) {
          console.error(`Error replaying event ${event.id}:`, error.message);
          // Continue with next event even if this one fails
        }
      }
      
      console.log(`Replay completed. Current offset: ${currentOffset}`);
      
      // After replay, process any buffered events that are now in order
      await processBufferedEvents();
      
    } else {
      console.log('No missed events found');
    }
    
    console.log('===========================');
    
    // Reset gap flag after successful replay
    gapDetected = false;
    
  } catch (error) {
    console.error('Error during event replay:', error.message);
  } finally {
    processing = false;
  }
}

/**
 * Start the subscriber service
 */
async function startSubscriber() {
  try {
    // Connect to database
    await connectDatabase();

    // Load subscriber configuration
    subscriberConfig = await getSubscriber(SUBSCRIBER_ID);
    
    if (!subscriberConfig) {
      console.error(`Subscriber ${SUBSCRIBER_ID} not found in database`);
      console.log('Please register this subscriber using the API:');
      console.log(`  POST /subscribers`);
      console.log(`  { "id": "${SUBSCRIBER_ID}", "name": "My Subscriber", "description": "..." }`);
      process.exit(1);
    }

    if (!subscriberConfig.isActive) {
      console.error(`Subscriber ${SUBSCRIBER_ID} is inactive`);
      process.exit(1);
    }

    console.log('===========================');
    console.log(`Subscriber: ${subscriberConfig.name}`);
    console.log(`ID: ${SUBSCRIBER_ID}`);
    console.log(`Max Retries: ${subscriberConfig.maxRetries}`);
    console.log(`Retry Backoff: ${subscriberConfig.retryBackoffMs}ms`);
    console.log(`Gap Detection: ${GAP_DETECTION_ENABLED ? '✅ ENABLED' : '❌ DISABLED'}`);
    console.log(`Replay Interval: ${EVENT_REPLAY_INTERVAL_MS / 1000}s`);
    console.log('===========================');

    // Get current offset
    const offset = await getSubscriberOffset(SUBSCRIBER_ID);
    currentOffset = offset.lastEventId;
    console.log(`Starting from offset: ${currentOffset}`);

    // Connect to RabbitMQ
    await connectRabbitMQ();

    // Subscribe to events
    const queueName = `${SUBSCRIBER_ID}-queue`;
    
    await subscribeToEvents(queueName, async (eventMessage) => {
      // Handle event with gap detection and ordering
      await handleIncomingEvent(eventMessage);
    });

    console.log('Subscriber is now listening for events...');
    console.log('===========================');

    // Initial replay check on startup
    setTimeout(() => {
      replayMissedEvents();
    }, 5000); // Wait 5 seconds after startup before first replay

    // Start periodic event replay check
    setInterval(() => {
      replayMissedEvents();
    }, EVENT_REPLAY_INTERVAL_MS);

  } catch (error) {
    console.error('Failed to start subscriber:', error.message);
    process.exit(1);
  }
}

// Graceful shutdown
async function shutdown() {
  console.log('\nShutting down subscriber...');
  
  // Wait for any in-progress processing
  while (processing) {
    console.log('Waiting for event processing to complete...');
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  await closeRabbitMQ();
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Start the subscriber
startSubscriber();
