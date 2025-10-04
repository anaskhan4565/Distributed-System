#!/bin/bash

# Script to register a new subscriber
# Usage: ./scripts/register-subscriber.sh <subscriber-id> <subscriber-name> [description]

if [ -z "$1" ] || [ -z "$2" ]; then
    echo "Usage: ./scripts/register-subscriber.sh <subscriber-id> <subscriber-name> [description]"
    echo ""
    echo "Example:"
    echo "  ./scripts/register-subscriber.sh subscriber-1 \"Email Service\" \"Handles email notifications\""
    exit 1
fi

SUBSCRIBER_ID="$1"
SUBSCRIBER_NAME="$2"
DESCRIPTION="${3:-Subscriber service}"

# Load environment variables
if [ -f .env ]; then
    export $(cat .env | grep -v '^#' | xargs)
fi

# Check if API key is set
if [ -z "$EVENT_API_KEY" ]; then
    echo "Error: EVENT_API_KEY not set in .env file"
    exit 1
fi

# Check if publisher is running
if ! curl -s http://localhost:${PUBLISHER_PORT:-3000}/health > /dev/null; then
    echo "Error: Publisher server is not running"
    echo "Please start the publisher first: npm run publisher"
    exit 1
fi

echo "Registering subscriber..."
echo "  ID: $SUBSCRIBER_ID"
echo "  Name: $SUBSCRIBER_NAME"
echo "  Description: $DESCRIPTION"
echo ""

RESPONSE=$(curl -s -X POST http://localhost:${PUBLISHER_PORT:-3000}/subscribers \
  -H "x-api-key: $EVENT_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{
    \"id\": \"$SUBSCRIBER_ID\",
    \"name\": \"$SUBSCRIBER_NAME\",
    \"description\": \"$DESCRIPTION\",
    \"maxRetries\": 3,
    \"retryBackoffMs\": 1000
  }")

# Check if registration was successful
if echo "$RESPONSE" | grep -q '"success":true'; then
    echo "✓ Subscriber registered successfully!"
    echo ""
    echo "You can now start the subscriber with:"
    echo "  SUBSCRIBER_ID=\"$SUBSCRIBER_ID\" npm run subscriber"
else
    echo "✗ Failed to register subscriber"
    echo ""
    echo "Response:"
    echo "$RESPONSE"
    exit 1
fi

