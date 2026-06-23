import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPreview, ContractsError } from '@/lib/contracts-room';

export const dynamic = 'force-dynamic';

const QuerySchema = z.object({
  inputValueCC: z.string(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    inputValueCC: url.searchParams.get('inputValueCC') ?? '',
    difficulty: url.searchParams.get('difficulty') ?? '',
  });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid query' }, { status: 400 });
  }
  let inputValueCC: bigint;
  try {
    inputValueCC = BigInt(parsed.data.inputValueCC);
  } catch {
    return NextResponse.json({ error: 'inputValueCC must be a bigint string' }, { status: 400 });
  }
  if (inputValueCC <= 0n) {
    return NextResponse.json({ ok: true, items: [], minOutputCC: '0', maxOutputCC: '0' });
  }
  try {
    const preview = await getPreview(inputValueCC, parsed.data.difficulty, 12);
    return NextResponse.json({ ok: true, ...preview });
  } catch (err) {
    const status = err instanceof ContractsError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
