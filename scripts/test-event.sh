#!/bin/bash

# Test script for triggering events
# Usage: ./scripts/test-event.sh

API_URL="http://localhost:3000/trigger-event"
API_KEY="${EVENT_API_KEY:-your-secure-api-key-here-change-this}"

echo "==========================="
echo "Testing Event Trigger"
echo "==========================="

# Test 1: Custom event
echo ""
echo "Test 1: Triggering custom event..."
curl -X POST "$API_URL" \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "event": "my.custom.event",
    "data": {
      "message": "This is a custom event!"
    }
  }'

echo ""
echo ""

# Test 2: User registration event
echo "Test 2: Triggering user registration event..."
curl -X POST "$API_URL" \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "event": "user.registered",
    "data": {
      "email": "test@example.com",
      "userId": "12345"
    }
  }'

echo ""
echo ""

# Test 3: Order placed event
echo "Test 3: Triggering order placed event..."
curl -X POST "$API_URL" \
  -H "x-api-key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "event": "order.placed",
    "data": {
      "orderId": "ORD-9876",
      "amount": 99.99,
      "items": 3
    }
  }'

echo ""
echo ""
echo "==========================="
echo "Tests completed!"
echo "===========================" 