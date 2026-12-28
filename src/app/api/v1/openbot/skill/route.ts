// GET /api/v1/openbot/skill — SKILL.md da skill "sorrigo-agenda" para o OpenBot (sem segredos).
import { skillOpenBot } from '@/lib/api-externa/skillOpenBot';
import { urlBase } from '@/lib/publico';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return new Response(skillOpenBot(urlBase()), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': 'attachment; filename="SKILL.md"',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
