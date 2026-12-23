import { Kart } from '../bilesenler';

interface BosSayfaOzellikleri {
  baslik: string;
  aciklama?: string;
}

/**
 * Henüz içeriği eklenmemiş sayfalar için sade boş durum şablonu.
 */
export function BosSayfa({
  baslik,
  aciklama = 'Bu alan henüz boş.',
}: BosSayfaOzellikleri) {
  return (
    <section aria-labelledby="sayfa-basligi" className="mx-auto flex max-w-4xl flex-col gap-5">
      <header>
        <h1
          id="sayfa-basligi"
          className="m-0 text-[26px] font-bold tracking-[-0.01em] text-metin md:text-[28px]"
        >
          {baslik}
        </h1>
      </header>
      <Kart className="text-[15px] text-ikincil">
        <p className="m-0">{aciklama}</p>
      </Kart>
    </section>
  );
}
