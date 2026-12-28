// GET /api/v1/openapi.json — público, para importar no OpenBot, Gemini, n8n, Postman ou Make.
import { NextResponse } from 'next/server';
import { especificacaoOpenApi } from '@/lib/api-externa/openapi';
import { CORS } from '@/lib/api-externa/servidor';
import { urlBase } from '@/lib/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export function GET() {
  return NextResponse.json(especificacaoOpenApi(urlBase()), {
    headers: { ...CORS, 'Cache-Control': 'public, max-age=300' },
  });
}
