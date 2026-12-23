import { useNavigate } from 'react-router';
import { sohbetOlustur, type Harness } from '../../api';
import { OnayDiyalogu } from '../../bilesenler';

// Kullanıcı çalıştırıcı seçmez; varsayılan beyin kullanılır (KARARLAR §4).
const VARSAYILAN_CALISTIRICI: Harness = 'codex';

/** Projede yeni sohbet açar ve sohbete gider. Liste menüsü ve detay sayfası aynı diyaloğu kullanır. */
export function YeniSohbetDiyalogu({ projeId, onKapat }: { projeId: string; onKapat: () => void }) {
  const navigate = useNavigate();
  return (
    <OnayDiyalogu
      baslik="Yeni sohbet"
      girdi={{ etiket: 'Sohbet adı' }}
      onayMetni="Sohbeti aç"
      onKapat={onKapat}
      onOnay={async (ad) => {
        const yeni = await sohbetOlustur(projeId, { ad, harness: VARSAYILAN_CALISTIRICI });
        navigate(`/sohbet/${yeni.id}`);
      }}
    />
  );
}
