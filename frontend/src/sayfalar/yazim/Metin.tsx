import { useNavigate } from 'react-router';
import { MarkdownGoster } from '../../okuyucu';
import { atifAdresiniOlustur } from '../ansiklopedi/yardimcilar';
import type { YazimProjesi } from './api';

export function Metin({ metin, wiki }: { metin: string; wiki: YazimProjesi['wiki'] }) {
  const git = useNavigate();
  return (
    <MarkdownGoster
      metin={metin}
      sayfaVarMi={(id) => wiki.some((sayfa) => sayfa.id === id)}
      onWikiBaglanti={(id) => {
        const sayfa = wiki.find((kayit) => kayit.id === id);
        if (sayfa) git(`/ansiklopedi/${sayfa.tip}/${encodeURIComponent(sayfa.id)}`);
      }}
      onAtif={(atif) => {
        if (atif.citekey === 'genel') return;
        git(atifAdresiniOlustur(atif));
      }}
    />
  );
}
