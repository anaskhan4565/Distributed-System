const amqp = require('amqplib');

let connection = null;
let channel = null;

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://localhost:5672';
const EXCHANGE_NAME = process.env.RABBITMQ_EXCHANGE || 'events';

async function connectRabbitMQ() {
  try {
    connection = await amqp.connect(RABBITMQ_URL);
    channel = await connection.createChannel();
    
    // Declare fanout exchange for broadcasting events to all subscribers
    await channel.assertExchange(EXCHANGE_NAME, 'fanout', { durable: true });
    
    console.log('===========================');
    console.log('RabbitMQ connected successfully');
    console.log(`Exchange: ${EXCHANGE_NAME} (fanout)`);
    console.log('===========================');

    // Handle connection errors
    connection.on('error', (err) => {
      console.error('RabbitMQ connection error:', err.message);
    });

    connection.on('close', () => {
      console.log('RabbitMQ connection closed');
    });

    return { connection, channel };
  } catch (error) {
    console.error('===========================');
    console.error('RabbitMQ connection error:', error.message);
    console.error('===========================');
    throw error;
  }
}

async function publishEvent(eventType, eventData, eventId) {
  if (!channel) {
    throw new Error('RabbitMQ channel not initialized');
  }

  const message = JSON.stringify({
    event: eventType,
    data: eventData,
    eventId: eventId || null,
    timestamp: new Date().toISOString()
  });

  const published = channel.publish(
    EXCHANGE_NAME,
    '', // routing key (ignored in fanout exchange)
    Buffer.from(message),
    { persistent: true }
  );

  return published;
}

async function subscribeToEvents(queueName, callback) {
  if (!channel) {
    throw new Error('RabbitMQ channel not initialized');
  }

  // Assert queue and bind to exchange
  const queue = await channel.assertQueue(queueName, { 
    durable: true,
    exclusive: false 
  });
  
  await channel.bindQueue(queue.queue, EXCHANGE_NAME, '');
  
  console.log(`Subscribed to exchange: ${EXCHANGE_NAME}`);
  console.log(`Queue: ${queue.queue}`);

  // Consume messages
  channel.consume(queue.queue, async (msg) => {
    if (msg) {
      try {
        const content = JSON.parse(msg.content.toString());
        await callback(content);
        channel.ack(msg); // Acknowledge after successful processing
      } catch (error) {
        console.error('Error processing message:', error.message);
        // Reject and requeue the message
        channel.nack(msg, false, true);
      }
    }
  });
}

async function closeRabbitMQ() {
  try {
    if (channel) await channel.close();
    if (connection) await connection.close();
    console.log('RabbitMQ connection closed');
  } catch (error) {
    console.error('Error closing RabbitMQ connection:', error.message);
  }
}

module.exports = {
  connectRabbitMQ,
  publishEvent,
  subscribeToEvents,
  closeRabbitMQ,
  EXCHANGE_NAME
}; 