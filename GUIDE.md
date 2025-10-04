# Distributed Event System - Complete Guide

A production-ready distributed event system built with Node.js, Express, PostgreSQL, and RabbitMQ. Features exactly-once delivery, automatic retry, dead-letter queue, and complete audit logging.

---

## Table of Contents

1. [Quick Start](#quick-start)
2. [System Overview](#system-overview)
3. [Installation](#installation)
4. [Configuration](#configuration)
5. [API Reference](#api-reference)
6. [Using the System](#using-the-system)
7. [Database](#database)
8. [Railway Deployment](#railway-deployment)
9. [Troubleshooting](#troubleshooting)
10. [Command Reference](#command-reference)

---

## Quick Start

Get up and running in 5 minutes:

```bash
# 1. Install dependencies
npm install

# 2. Setup environment
cp env.example .env
# Edit .env and change EVENT_API_KEY to something secure

# 3. Start PostgreSQL and RabbitMQ
docker-compose up -d

# 4. Setup database
npm run prisma:generate
npm run prisma:migrate

# 5. Start publisher (Terminal 1)
npm run publisher

# 6. Register a subscriber (Terminal 2)
./scripts/register-subscriber.sh subscriber-1 "My Service"

# 7. Start subscriber (Terminal 2)
npm run subscriber

# 8. Test it (Terminal 3)
curl -X POST http://localhost:3000/publish \
  -H "x-api-key: my-super-secret-key-12345-change-in-production" \
  -H "Content-Type: application/json" \
  -d '{"event": "test", "data": {"message": "Hello World"}}'
```

**Success!** Check Terminal 2 - you should see the event being processed.

---

## System Overview

### Architecture

```
Client Apps
    ↓ (HTTP with API key)
Publisher API (Express)
    ↓
PostgreSQL (Source of Truth) + RabbitMQ (Real-time Distribution)
    ↓
Multiple Subscriber Services
```

### Key Features

✅ **Durable Storage** - All events in PostgreSQL  
✅ **Exactly-Once Delivery** - Per-subscriber offset tracking  
✅ **Global Event Ordering** - Events processed by ID order  
✅ **Automatic Retry** - Exponential backoff with jitter  
✅ **Dead Letter Queue** - Failed events captured per subscriber  
✅ **Event Replay** - Automatic replay after downtime  
✅ **Audit Logging** - Complete operation history  
✅ **TTL Management** - Configurable event expiration  
✅ **API Security** - API key authentication  
✅ **API Documentation** - Interactive Swagger UI  

### Tech Stack

- **Node.js v16+** (compatible with v24.x)
- **Express.js** - REST API framework
- **PostgreSQL** - Event storage database
- **Prisma ORM** - Database ORM
- **RabbitMQ** - Message broker (fanout pattern)
- **Docker** - Local development infrastructure

---

## Installation

### Prerequisites

- Node.js v16 or higher
- Docker and Docker Compose
- curl or similar (for testing)

### Step 1: Clone and Install

```bash
# Navigate to project directory
cd "DIstributed System"

# Install dependencies
npm install
```

### Step 2: Create Environment File

```bash
# Copy the example
cp env.example .env

# Edit .env and update these values:
nano .env  # or use any text editor
```

**Important**: Change the `EVENT_API_KEY` to something secure and random (32+ characters).

### Step 3: Start Infrastructure

```bash
# Start PostgreSQL and RabbitMQ
docker-compose up -d

# Wait 10-20 seconds for services to initialize

# Verify they're running
docker-compose ps
```

You should see both `postgres` and `rabbitmq` with status "Up (healthy)".

### Step 4: Setup Database

```bash
# Generate Prisma client
npm run prisma:generate

# Run migrations (creates all tables)
npm run prisma:migrate
```

This creates 5 tables: Event, Subscriber, SubscriberOffset, DeadLetterEvent, AuditLog.

### Step 5: Start the Publisher

```bash
# In Terminal 1
npm run publisher
```

You should see:
```
===========================
Database connected successfully
===========================
RabbitMQ connected successfully
===========================
Publisher server running on port 3000
Event TTL: 7 days
===========================
```

### Step 6: Register a Subscriber

Before starting any subscriber service, you must register it:

**Option A - Using the helper script:**
```bash
chmod +x scripts/register-subscriber.sh
./scripts/register-subscriber.sh subscriber-1 "My Service" "Description"
```

**Option B - Using curl:**
```bash
curl -X POST http://localhost:3000/subscribe/register \
  -H "x-api-key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "subscriber-1",
    "name": "My Service",
    "description": "Main event handler"
  }'
```

### Step 7: Start the Subscriber

```bash
# In Terminal 2
npm run subscriber
```

You should see:
```
===========================
Subscriber: My Service
ID: subscriber-1
Max Retries: 3
===========================
Subscriber is now listening for events...
```

### Step 8: Test the System

```bash
# In Terminal 3
curl -X POST http://localhost:3000/publish \
  -H "x-api-key: YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "event": "user.registered",
    "data": {
      "userId": "12345",
      "email": "user@example.com"
    }
  }'
```

Check Terminal 2 (subscriber) - you should see the event being processed!

---

## Configuration

All configuration is done via the `.env` file:

### Database Configuration

```env
DATABASE_URL="postgresql://eventuser:eventpass@localhost:5433/event_system?schema=public"
```

- For local: Use the default (Docker creates this)
- For Railway: Use the provided PostgreSQL connection URL

### RabbitMQ Configuration

```env
RABBITMQ_URL="amqp://guest:guest@localhost:5672"
RABBITMQ_EXCHANGE="events"
```

- For local: Use the default
- For production: Use CloudAMQP or managed RabbitMQ service

### Security Configuration

```env
EVENT_API_KEY="your-secure-api-key-here-change-this"
```

**CRITICAL**: Change this in production! Use a strong random key (32+ characters).

### Publisher Configuration

```env
PUBLISHER_PORT=3000
```

Railway will override this with the `PORT` environment variable automatically.

### Event Configuration

```env
EVENT_TTL_DAYS=7
```

- How long events are stored before cleanup
- Can be overridden per event via API
- Recommended: 7-30 days

### Subscriber Configuration

```env
SUBSCRIBER_ID="subscriber-1"
EVENT_REPLAY_INTERVAL_MS=300000
```

- `SUBSCRIBER_ID`: Unique identifier for this subscriber instance
- `EVENT_REPLAY_INTERVAL_MS`: How often to check for missed events (5 minutes default)

### Retry Configuration

```env
MAX_RETRY_ATTEMPTS=3
RETRY_BACKOFF_MS=1000
RETRY_BACKOFF_MULTIPLIER=2
```

- Controls retry behavior for failed events
- Can be overridden per subscriber

---

## API Reference

All endpoints require API key authentication via `x-api-key` header (except `/health` and `/api-docs`).

**Interactive Documentation**: http://localhost:3000/api-docs

### Health Check

**`GET /health`**

Check API health status (no authentication required).

```bash
curl http://localhost:3000/health
```

Response:
```json
{
  "status": "healthy",
  "service": "publisher",
  "ttl_days": 7
}
```

---

### Publish Event

**`POST /publish`**

Publish a new event to all active subscribers.

Headers:
- `x-api-key` (required): Your API key
- `x-trace-id` (optional): For distributed tracing
- `x-publisher-id` (optional): Publisher identifier

Request:
```json
{
  "event": "user.registered",
  "data": {
    "userId": "12345",
    "email": "user@example.com"
  },
  "ttl": 7
}
```

Fields:
- `event` (string, required): Event type
- `data` (object, required): Event payload
- `ttl` (integer, optional): Time-to-live in days (overrides default)

Response:
```json
{
  "success": true,
  "message": "Event published successfully",
  "eventId": 123,
  "eventType": "user.registered",
  "timestamp": "2025-10-04T12:00:00.000Z",
  "expiresAt": "2025-10-11T12:00:00.000Z",
  "traceId": "trace-1728..."
}
```

Example:
```bash
curl -X POST http://localhost:3000/publish \
  -H "x-api-key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "event": "order.placed",
    "data": {"orderId": "ORD-9876", "amount": 99.99}
  }'
```

---

### Get Events

**`GET /events`**

Retrieve recent events.

Query Parameters:
- `limit` (optional): Max events to return (default: 50)
- `eventType` (optional): Filter by event type
- `since` (optional): Get events after this event ID

```bash
# Get last 10 events
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/events?limit=10"

# Get events since ID 100
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/events?since=100"

# Filter by event type
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/events?eventType=user.registered"
```

---

### Replay Events

**`GET /events/replay`**

Get missed events for a specific subscriber.

Query Parameters:
- `subscriberId` (required): Subscriber ID
- `limit` (optional): Max events to return (default: 100)

```bash
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/events/replay?subscriberId=subscriber-1&limit=50"
```

Response includes all events since the subscriber's last processed offset.

---

### Register Subscriber

**`POST /subscribe/register`** or **`POST /subscribers`**

Register a new subscriber.

Request:
```json
{
  "id": "email-service",
  "name": "Email Notification Service",
  "description": "Sends email notifications",
  "webhookUrl": "https://example.com/webhook",
  "maxRetries": 3,
  "retryBackoffMs": 1000
}
```

Fields:
- `id` (string, required): Unique subscriber ID
- `name` (string, required): Human-readable name
- `description` (string, optional): Description
- `webhookUrl` (string, optional): Webhook URL (future use)
- `maxRetries` (integer, optional): Max retry attempts (default: 3)
- `retryBackoffMs` (integer, optional): Initial backoff delay (default: 1000ms)

```bash
curl -X POST http://localhost:3000/subscribe/register \
  -H "x-api-key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "notification-service",
    "name": "Notification Service",
    "maxRetries": 5
  }'
```

---

### List Subscribers

**`GET /subscribers`**

List all registered subscribers.

Query Parameters:
- `includeInactive` (optional): Include inactive subscribers (default: false)
- `limit` (optional): Max subscribers to return (default: 100)
- `offset` (optional): Pagination offset (default: 0)

```bash
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/subscribers"
```

---

### Get Subscriber

**`GET /subscribers/:id`**

Get details of a specific subscriber.

```bash
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/subscribers/email-service"
```

Response includes current offset and DLQ count.

---

### Update Subscriber

**`PATCH /subscribers/:id`**

Update subscriber configuration.

```bash
curl -X PATCH http://localhost:3000/subscribers/email-service \
  -H "x-api-key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"maxRetries": 5, "retryBackoffMs": 2000}'
```

Allowed fields: `name`, `description`, `webhookUrl`, `maxRetries`, `retryBackoffMs`

---

### Unregister Subscriber

**`DELETE /subscribe/unregister/:id`** or **`DELETE /subscribers/:id`**

Deactivate a subscriber (soft delete).

```bash
curl -X DELETE http://localhost:3000/subscribe/unregister/email-service \
  -H "x-api-key: YOUR_KEY"
```

---

### Reactivate Subscriber

**`POST /subscribers/:id/reactivate`**

Reactivate an inactive subscriber.

```bash
curl -X POST http://localhost:3000/subscribers/email-service/reactivate \
  -H "x-api-key: YOUR_KEY"
```

---

### Get Dead Letter Queue

**`GET /subscribers/:id/dlq`**

Get dead-letter events for a subscriber.

Query Parameters:
- `limit` (optional): Max events to return (default: 50)
- `offset` (optional): Pagination offset
- `includeProcessed` (optional): Include processed DLQ events (default: false)

```bash
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/subscribers/email-service/dlq?limit=20"
```

---

### Get Audit Logs

**`GET /audit-logs`**

Retrieve audit logs.

Query Parameters:
- `eventId` (optional): Filter by event ID
- `subscriberId` (optional): Filter by subscriber ID
- `action` (optional): Filter by action type
- `status` (optional): Filter by status (success, failure, retry)
- `startDate` (optional): Start date (ISO 8601)
- `endDate` (optional): End date (ISO 8601)
- `limit` (optional): Max logs to return (default: 100)
- `offset` (optional): Pagination offset

```bash
# Get all logs
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/audit-logs?limit=50"

# Get failed events
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/audit-logs?status=failure"

# Get logs for specific subscriber
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/audit-logs?subscriberId=email-service"
```

---

## Using the System

### Running Multiple Subscribers

Each subscriber must be registered first, then you can run multiple instances:

```bash
# Terminal 1: Register and start first subscriber
./scripts/register-subscriber.sh subscriber-1 "Email Service"
SUBSCRIBER_ID="subscriber-1" npm run subscriber

# Terminal 2: Register and start second subscriber
./scripts/register-subscriber.sh subscriber-2 "Analytics Service"
SUBSCRIBER_ID="subscriber-2" npm run subscriber

# Terminal 3: Register and start third subscriber
./scripts/register-subscriber.sh subscriber-3 "Notification Service"
SUBSCRIBER_ID="subscriber-3" npm run subscriber
```

All subscribers will receive every event (fanout pattern).

### Adding Custom Event Handlers

Edit `src/subscriber/server.js` and modify the `processEvent()` function:

```javascript
async function processEvent(eventMessage) {
  const { event, data, timestamp, eventId } = eventMessage;
  
  switch (event) {
    case 'user.registered':
      console.log(`New user: ${data.email}`);
      // Add your logic here
      break;
      
    case 'order.placed':
      console.log(`Order ${data.orderId}: $${data.amount}`);
      // Add your logic here
      break;
      
    case 'your.custom.event':
      // Your custom logic
      break;
      
    default:
      console.log(`No handler for: ${event}`);
  }
}
```

### Testing Event Replay

```bash
# 1. Stop a subscriber
pkill -f "SUBSCRIBER_ID=subscriber-1"

# 2. Publish events while subscriber is down
for i in {1..5}; do
  curl -X POST http://localhost:3000/publish \
    -H "x-api-key: YOUR_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"event\":\"test.replay\",\"data\":{\"count\":$i}}"
done

# 3. Restart subscriber - it will automatically replay missed events
SUBSCRIBER_ID="subscriber-1" npm run subscriber
```

### Testing Retry and DLQ

Publish a `test.error` event to trigger errors:

```bash
curl -X POST http://localhost:3000/publish \
  -H "x-api-key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"event":"test.error","data":{"test":"dlq"}}'
```

Watch subscriber logs - you'll see 3 retry attempts with exponential backoff, then the event goes to the DLQ.

Check the DLQ:
```bash
curl -H "x-api-key: YOUR_KEY" \
  "http://localhost:3000/subscribers/subscriber-1/dlq"
```

---

## Database

### Viewing the Database

#### Option 1: Prisma Studio (Easiest - GUI)

```bash
npm run prisma:studio
```

Open browser to: **http://localhost:5555**

You'll see a beautiful web interface to browse all tables, view events, search data, etc.

#### Option 2: Direct PostgreSQL Connection

```bash
PGPASSWORD=eventpass psql -h localhost -p 5433 -U eventuser -d event_system
```

Then run SQL queries:

```sql
-- See all events
SELECT * FROM "Event" ORDER BY id DESC LIMIT 10;

-- See specific event
SELECT id, "eventType", "eventData", "createdAt" 
FROM "Event" 
WHERE id = 5;

-- Count total events
SELECT COUNT(*) FROM "Event";

-- See subscriber offsets
SELECT * FROM "SubscriberOffset";

-- Check DLQ
SELECT * FROM "DeadLetterEvent" WHERE "processedAt" IS NULL;

-- View audit logs
SELECT * FROM "AuditLog" ORDER BY "createdAt" DESC LIMIT 20;
```

#### Option 3: PostgreSQL GUI Clients

Use any PostgreSQL client (pgAdmin, DBeaver, TablePlus, DataGrip):

**Connection Details:**
```
Host: localhost
Port: 5433
Database: event_system
Username: eventuser
Password: eventpass
```

### Database Schema

The system uses 5 tables:

1. **Event** - All published events
   - Fields: id, eventType, eventData, createdAt, expiresAt, publishedBy, traceId
   - Indexes: createdAt, eventType, expiresAt

2. **Subscriber** - Registered subscribers
   - Fields: id, name, description, webhookUrl, isActive, maxRetries, retryBackoffMs
   - Index: isActive

3. **SubscriberOffset** - Per-subscriber checkpoints
   - Fields: id, subscriberId, lastEventId, lastProcessedAt
   - Unique: subscriberId

4. **DeadLetterEvent** - Failed events
   - Fields: id, subscriberId, eventId, eventType, eventData, error, retryCount, processedAt
   - Indexes: subscriberId+createdAt, eventId, processedAt

5. **AuditLog** - Audit trail
   - Fields: id, eventId, subscriberId, action, status, details, createdAt
   - Indexes: eventId, subscriberId, createdAt, action+status

### Database Cleanup

Events older than TTL can be cleaned up:

```bash
npm run cleanup
```

This removes events older than `EVENT_TTL_DAYS`.

---

## Railway Deployment

### Prerequisites

- Railway account (https://railway.app)
- GitHub repository with your code

### Step 1: Create Railway Project

1. Go to https://railway.app
2. Click "New Project"
3. Choose "Empty Project"

### Step 2: Add PostgreSQL

1. Click "New"
2. Select "Database" → "PostgreSQL"
3. Railway provisions a PostgreSQL instance
4. Copy the `DATABASE_URL` connection string

### Step 3: Add RabbitMQ

**Option A: CloudAMQP (Recommended)**

1. Go to https://www.cloudamqp.com/
2. Create a free "Little Lemur" plan
3. Copy the AMQP URL

**Option B: Deploy RabbitMQ on Railway**

1. Create new service from Docker image
2. Use image: `rabbitmq:3.12-management-alpine`
3. Add environment variables:
   - `RABBITMQ_DEFAULT_USER=guest`
   - `RABBITMQ_DEFAULT_PASS=<strong-password>`
4. Expose port 5672

### Step 4: Deploy Publisher Service

1. Click "New" → "GitHub Repo"
2. Connect your repository
3. Set environment variables:
   ```
   DATABASE_URL=<from-railway-postgres>
   RABBITMQ_URL=<from-cloudamqp-or-railway>
   EVENT_API_KEY=<strong-random-key-32-chars>
   EVENT_TTL_DAYS=7
   RABBITMQ_EXCHANGE=events
   ```
4. Set start command: `npm run publisher`
5. Deploy
6. Note the public URL

### Step 5: Run Database Migrations

Using Railway CLI:
```bash
railway link <project-id>
railway run npx prisma migrate deploy
```

Or using local environment:
```bash
DATABASE_URL="<railway-postgres-url>" npx prisma migrate deploy
```

### Step 6: Register Subscribers

After publisher is deployed:

```bash
curl -X POST https://your-app.railway.app/subscribe/register \
  -H "x-api-key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "subscriber-1",
    "name": "Email Service"
  }'
```

### Step 7: Deploy Subscriber Services

For each subscriber:

1. Create new Railway service (same repo or separate)
2. Set environment variables:
   ```
   DATABASE_URL=<same-as-publisher>
   RABBITMQ_URL=<same-as-publisher>
   EVENT_API_KEY=<same-as-publisher>
   SUBSCRIBER_ID=<unique-id>
   EVENT_REPLAY_INTERVAL_MS=300000
   ```
3. Set start command: `npm run subscriber`
4. Deploy

### Step 8: Test

```bash
curl -X POST https://your-app.railway.app/publish \
  -H "x-api-key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"event": "test", "data": {"message": "Hello from Railway"}}'
```

Check your subscriber logs in Railway dashboard - should see the event processed!

---

## Troubleshooting

### Publisher Won't Start

**Error**: "Event key not set"
- **Fix**: Create `.env` file and set `EVENT_API_KEY`

**Error**: "Database connection error"
- **Fix**: Verify Docker is running: `docker-compose ps`
- **Fix**: Check DATABASE_URL in `.env`

**Error**: "RabbitMQ connection error"
- **Fix**: Verify Docker is running: `docker-compose ps`
- **Fix**: Check RABBITMQ_URL in `.env`

### Subscriber Won't Start

**Error**: "Subscriber X not found in database"
- **Fix**: Register the subscriber first via API or script

**Error**: "Subscriber X is inactive"
- **Fix**: Reactivate: `curl -X POST http://localhost:3000/subscribers/X/reactivate -H "x-api-key: YOUR_KEY"`

### Events Not Being Processed

1. Check subscriber is running: `ps aux | grep subscriber`
2. Check subscriber is active: `curl http://localhost:3000/subscribers/X -H "x-api-key: YOUR_KEY"`
3. Check subscriber logs for errors
4. Check DLQ: `curl http://localhost:3000/subscribers/X/dlq -H "x-api-key: YOUR_KEY"`
5. Check audit logs: `curl http://localhost:3000/audit-logs?subscriberId=X -H "x-api-key: YOUR_KEY"`

### API Key Issues

**Error**: "403 Forbidden"
- Verify `x-api-key` header is included in request
- Check API key matches `EVENT_API_KEY` in `.env`
- No extra whitespace in the key

### Database Issues

**Error**: "Can't connect to database"
```bash
# Check PostgreSQL is running
docker-compose ps postgres

# Test connection
PGPASSWORD=eventpass psql -h localhost -p 5433 -U eventuser -d event_system -c "SELECT 1"

# Restart if needed
docker-compose restart postgres
```

**Error**: "Tables don't exist"
```bash
# Run migrations
npm run prisma:generate
npm run prisma:migrate
```

### RabbitMQ Issues

**Error**: "RabbitMQ connection failed"
```bash
# Check RabbitMQ is running
docker-compose ps rabbitmq

# Access management UI
# http://localhost:15672 (guest/guest)

# Restart if needed
docker-compose restart rabbitmq
```

### Port Already in Use

**Error**: "Port 3000 already in use"
- Change `PUBLISHER_PORT` in `.env`
- Or stop the process using port 3000

**Error**: "Port 5432/5672 already in use"
- Change port mapping in `docker-compose.yml`
- Or stop the conflicting service

### Cleanup

Stop everything:
```bash
# Stop publisher and subscribers
pkill -f "node src/publisher"
pkill -f "node src/subscriber"

# Stop Docker containers
docker-compose down

# Remove all data (careful!)
docker-compose down -v
```

---

## Command Reference

### NPM Scripts

```bash
npm run publisher           # Start API server
npm run subscriber          # Start subscriber
npm run prisma:generate     # Generate Prisma client
npm run prisma:migrate      # Run database migrations
npm run prisma:studio       # Open database GUI
npm run cleanup             # Cleanup old events
npm run test:event          # Test event publishing
```

### Docker Commands

```bash
docker-compose up -d        # Start services
docker-compose down         # Stop services
docker-compose down -v      # Stop and remove data
docker-compose ps           # Check status
docker-compose logs -f      # View logs
docker-compose restart      # Restart services
```

### Helper Scripts

```bash
# Register subscriber
./scripts/register-subscriber.sh <id> "<name>" "[description]"

# Test event
./scripts/test-event.sh

# Check system status
./scripts/check-status.sh

# Cleanup old events
npm run cleanup
```

### Common Curl Commands

```bash
# Health check
curl http://localhost:3000/health

# Publish event
curl -X POST http://localhost:3000/publish \
  -H "x-api-key: YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{"event": "test", "data": {}}'

# List subscribers
curl -H "x-api-key: YOUR_KEY" http://localhost:3000/subscribers

# Get events
curl -H "x-api-key: YOUR_KEY" "http://localhost:3000/events?limit=10"

# Check DLQ
curl -H "x-api-key: YOUR_KEY" "http://localhost:3000/subscribers/X/dlq"

# Audit logs
curl -H "x-api-key: YOUR_KEY" "http://localhost:3000/audit-logs?limit=50"
```

### Database Commands

```bash
# Connect to database
PGPASSWORD=eventpass psql -h localhost -p 5433 -U eventuser -d event_system

# Open Prisma Studio
npm run prisma:studio
# Then open http://localhost:5555

# Run migrations
npx prisma migrate deploy

# Reset database (dev only!)
npx prisma migrate reset
```

---

## Additional Resources

### URLs

- **API Documentation**: http://localhost:3000/api-docs
- **Health Check**: http://localhost:3000/health
- **RabbitMQ Management**: http://localhost:15672 (guest/guest)
- **Prisma Studio**: http://localhost:5555 (after `npm run prisma:studio`)
- **PostgreSQL**: localhost:5433

### Key Concepts

**Exactly-Once Semantics**: Each subscriber tracks its last processed event ID (offset) in the database. Events are only marked as processed after successful handling, preventing duplicates or data loss.

**Global Event Ordering**: Events are processed in strict ID order (auto-incrementing), not timestamp order. This ensures consistency even across restarts and replays.

**Event Replay**: When a subscriber restarts, it automatically fetches and processes all events since its last offset. This happens both on startup and periodically (every 5 minutes by default).

**Retry Policy**: Failed events are automatically retried with exponential backoff (e.g., 1s, 2s, 4s). After max retries, events go to the Dead Letter Queue for manual review.

**Dead Letter Queue (DLQ)**: Per-subscriber storage for events that failed after all retry attempts. These can be queried via API and manually reprocessed.

**Audit Trail**: Every operation (publish, process, retry, DLQ, subscriber management) is logged to the AuditLog table with timestamps, status, and details.

---

## System Features Summary

✅ **Event Publishing**: REST API with API key authentication  
✅ **Event Storage**: PostgreSQL with configurable TTL (7 days default)  
✅ **Event Distribution**: RabbitMQ fanout exchange to all subscribers  
✅ **Exactly-Once Delivery**: Per-subscriber offset tracking in database  
✅ **Global Ordering**: Events processed by ID order  
✅ **Automatic Retry**: Exponential backoff with jitter  
✅ **Dead Letter Queue**: Failed events captured per subscriber  
✅ **Event Replay**: Automatic replay after downtime  
✅ **Subscriber Management**: Dynamic registration/unregistration via API  
✅ **Audit Logging**: Complete operation history  
✅ **API Documentation**: Interactive Swagger UI  
✅ **Multiple Subscribers**: Fanout pattern supports unlimited subscribers  
✅ **Railway Ready**: Full deployment documentation  

---

## Production Checklist

- [ ] Set strong `EVENT_API_KEY` (32+ random characters)
- [ ] Configure appropriate `EVENT_TTL_DAYS` for your needs
- [ ] Set up PostgreSQL with backups
- [ ] Set up RabbitMQ cluster or CloudAMQP
- [ ] Enable HTTPS/TLS
- [ ] Configure log aggregation (Datadog, LogDNA, etc.)
- [ ] Set up monitoring and alerts
- [ ] Schedule cleanup job: `npm run cleanup`
- [ ] Document subscriber onboarding process
- [ ] Plan API key rotation schedule (every 90 days)
- [ ] Test disaster recovery procedures

---

**System Status**: Production Ready ✅  
**Version**: 1.0.0  
**Node.js**: v16+ (v24.x compatible)  
**Database**: PostgreSQL via Prisma ORM  
**Message Broker**: RabbitMQ (fanout exchange)  

---

For questions or issues, check:
1. API documentation: http://localhost:3000/api-docs
2. Audit logs for errors
3. Dead letter queue for failed events
4. System logs in terminal or Railway dashboard

