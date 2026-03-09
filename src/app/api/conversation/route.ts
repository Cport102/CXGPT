import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export async function POST() {
  const conversation = await prisma.conversation.create({ data: {} });
  return NextResponse.json({ conversationId: conversation.id });
}
