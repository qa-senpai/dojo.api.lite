import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { errorResponse } from '@/lib/errors';
import { findUserById } from '@/lib/mock-db';

export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);

    if (auth.type === 'client') {
      return NextResponse.json({
        sub: auth.sub,
        type: 'client',
        scopes: auth.scopes,
      });
    }

    const user = findUserById(auth.sub);

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
