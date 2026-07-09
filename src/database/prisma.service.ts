import 'dotenv/config';
import { PrismaClient } from '@prisma/client/extension';
import { PrismaPg } from '@prisma/adapter-pg';
import { Injectable } from '@nestjs/common';

const connectionString = `${process.env.DATABASE_URL} `;

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

export { prisma };
