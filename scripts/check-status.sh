#!/bin/bash

# Status checker for the distributed event system
# Usage: ./scripts/check-status.sh

echo "==========================="
echo "System Status Check"
echo "==========================="
echo ""

# Check PostgreSQL
echo "Checking PostgreSQL..."
if docker ps | grep -q "event-system-postgres"; then
    echo "✓ PostgreSQL is running"
else
    echo "✗ PostgreSQL is NOT running"
    echo "  Start with: docker-compose up -d postgres"
fi
echo ""

# Check RabbitMQ
echo "Checking RabbitMQ..."
if docker ps | grep -q "event-system-rabbitmq"; then
    echo "✓ RabbitMQ is running"
else
    echo "✗ RabbitMQ is NOT running"
    echo "  Start with: docker-compose up -d rabbitmq"
fi
echo ""

# Check Publisher API
echo "Checking Publisher API..."
if curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health | grep -q "200"; then
    echo "✓ Publisher API is running on port 3000"
else
    echo "✗ Publisher API is NOT running"
    echo "  Start with: npm run publisher"
fi
echo ""

# Check RabbitMQ Management UI
echo "Checking RabbitMQ Management UI..."
if curl -s -o /dev/null -w "%{http_code}" http://localhost:15672 | grep -q "200"; then
    echo "✓ RabbitMQ Management UI is accessible"
    echo "  URL: http://localhost:15672 (guest/guest)"
else
    echo "✗ RabbitMQ Management UI is NOT accessible"
fi
echo ""

# Check .env file
echo "Checking configuration..."
if [ -f ".env" ]; then
    echo "✓ .env file exists"
    if grep -q "EVENT_API_KEY" .env; then
        echo "✓ EVENT_API_KEY is configured"
    else
        echo "✗ EVENT_API_KEY is NOT configured"
    fi
else
    echo "✗ .env file does NOT exist"
    echo "  Create with: cp .env.example .env"
fi
echo ""

echo "==========================="
echo "Status Check Complete"
echo "===========================" 