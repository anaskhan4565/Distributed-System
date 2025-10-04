const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function connectDatabase() {
  try {
    await prisma.$connect();
    console.log('===========================');
    console.log('Database connected successfully');
    console.log('===========================');
  } catch (error) {
    console.error('===========================');
    console.error('Database connection error:', error.message);
    console.error('===========================');
    process.exit(1);
  }
}

async function disconnectDatabase() {
  await prisma.$disconnect();
  console.log('Database disconnected');
}

module.exports = {
  prisma,
  connectDatabase,
  disconnectDatabase
}; 