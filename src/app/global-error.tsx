'use client';

/**
 * Último recurso: o layout raiz quebrou. Não tem os estilos do app (Tailwind),
 * por isso usa estilos próprios simples.
 */
export default function ErroGeral({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'system-ui, sans-serif',
          background: '#f8fafc',
          color: '#334155',
        }}
      >
        <title>SorriGo - Erro</title>
        <main style={{ maxWidth: 420, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, color: '#0f172a' }}>O SorriGo encontrou um erro</h1>
          <p style={{ fontSize: 14, lineHeight: 1.5 }}>
            Seus dados estão salvos. Tente de novo ou recarregue a página.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 20 }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{
                background: '#4048d8',
                color: '#fff',
                border: 0,
                borderRadius: 8,
                padding: '10px 16px',
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Tentar de novo
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                background: '#fff',
                color: '#334155',
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                padding: '10px 16px',
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Recarregar
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
