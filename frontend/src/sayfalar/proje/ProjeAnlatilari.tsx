import { Link, useNavigate } from 'react-router';
import { AnlatiListesi } from '../atlas/AnlatiListesi';

export function ProjeAnlatilari({ projeId }: { projeId: string }) {
  const navigate = useNavigate();
  const atlas = `/projeler/${encodeURIComponent(projeId)}/atlas`;
  return (
    <section aria-labelledby="atlas-baslik" className="pj-bolum">
      <div className="pj-bolum__bas">
        <h2 id="atlas-baslik" className="pj-bolum__baslik">
          Atlas
        </h2>
        <Link
          to={atlas}
          className="pj-bolum__dugme"
        >
          Atlasta aç
        </Link>
      </div>
      <AnlatiListesi
        projeId={projeId}
        onSec={(id) => navigate(`${atlas}?anlati=${encodeURIComponent(id)}`)}
      />
    </section>
  );
}
