export function ConfigGuide() {
  return (
    <div className="config-page">
      <div className="config-card">
        <div className="logo-circle">C</div>
        <h1>Falta configurar Supabase</h1>
        <p className="muted">
          El dashboard necesita la URL y la <code>anon key</code> de tu proyecto para conectarse.
        </p>
        <ol className="config-steps">
          <li>
            En la carpeta <code>ChuicaDashboard</code>, copia <code>.env.example</code> como{' '}
            <code>.env.local</code>.
          </li>
          <li>
            En Supabase entra a <strong>Project Settings → API</strong> y copia <strong>Project URL</strong> y{' '}
            <strong>anon public key</strong>.
          </li>
          <li>
            Pega ambos valores en <code>.env.local</code>:
            <pre>{`VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...`}</pre>
          </li>
          <li>
            Reinicia el servidor: <code>npm run dev</code> y recarga esta página.
          </li>
        </ol>
        <p className="hint">
          Lee <code>docs/TUTORIAL_SUPABASE.md</code> para la guía completa paso a paso.
        </p>
      </div>
    </div>
  );
}
