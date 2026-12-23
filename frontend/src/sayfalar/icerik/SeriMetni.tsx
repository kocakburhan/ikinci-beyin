import { useNavigate } from 'react-router';
import { MarkdownGoster } from '../../okuyucu';
import { atifAdresiniOlustur, wikiYolundanAdrese } from '../ansiklopedi/yardimcilar';
import { wikiVarSorgula } from '../ansiklopedi/api';

export function SeriMetni({ metin }: { metin: string }) {
  const navigate = useNavigate();
  return (
    <MarkdownGoster
      metin={metin}
      className="my-2 rounded-xl px-3 py-1 break-words"
      onAtif={(atif) => navigate(atifAdresiniOlustur(atif))}
      onWikiBaglanti={(id) => {
        void wikiVarSorgula([id])
          .then((sayfalar) => {
            const yol = sayfalar[id];
            const adres = yol ? wikiYolundanAdrese(yol) : null;
            void navigate(adres ?? `/ansiklopedi?q=${encodeURIComponent(id)}`);
          })
          .catch(() => { void navigate(`/ansiklopedi?q=${encodeURIComponent(id)}`); });
      }}
    />
  );
}
