import { NextResponse } from 'next/server';
import { createUser, findUserByEmail } from '@/lib/db';
import { hashPassword } from '@/lib/password';
import { registerSchema } from '@/lib/validations/auth';

export async function POST(req: Request) {
  const body = await req.json();
  const validated = registerSchema.safeParse(body);

  if (!validated.success) {
    return NextResponse.json(
      { error: validated.error.issues[0]?.message ?? 'Invalid data' },
      { status: 400 },
    );
  }

  const { name, email, password } = validated.data;

  const existing = findUserByEmail(email);
  if (existing) {
    return NextResponse.json(
      { error: 'Email already registered' },
      { status: 409 },
    );
  }

  const hashedPassword = await hashPassword(password);

  const user = createUser({ email, name, hashedPassword });

  return NextResponse.json(
    {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
    { status: 201 },
  );
}
