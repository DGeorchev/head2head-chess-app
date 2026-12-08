export default function NotFoundPage({ navigate }) {
  return (
    <main className="page narrow">
      <section className="card">
        <h1>Page not found</h1>
        <p className="muted">That address doesn't match any page.</p>
        <div className="actions">
          <button type="button" onClick={() => navigate('/')}>Back to lobby</button>
        </div>
      </section>
    </main>
  );
}
