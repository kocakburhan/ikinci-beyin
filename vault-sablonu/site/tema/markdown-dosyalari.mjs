// A Markdown file is rendered once at its section or article URL.
export function markdownDosyalari() {
  return (agac, dosya) => {
    const yol = String(dosya.path ?? '').split('/').filter(Boolean);
    const koleksiyon = yol.at(-2);
    const dil = yol.at(-3);
    if (!['sayfalar', 'yazilar'].includes(koleksiyon) || !['tr', 'en'].includes(dil)) return;
    const derinlik = (dil === 'en' ? 1 : 0) + (koleksiyon === 'yazilar' ? 2 : 1);

    function baglantilariDuzenle(dugum) {
      for (const alan of ['href', 'src']) {
        const adres = dugum.properties?.[alan];
        if (typeof adres === 'string' && adres.startsWith('/dosyalar/')) {
          dugum.properties[alan] = '../'.repeat(derinlik) + adres.slice(1);
        }
      }
      for (const cocuk of dugum.children ?? []) baglantilariDuzenle(cocuk);
    }

    baglantilariDuzenle(agac);
  };
}
