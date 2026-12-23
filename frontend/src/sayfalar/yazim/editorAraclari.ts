export type Secim = { bas: number; son: number };
export type Duzenleme = Secim & { metin: string };
export type Bicim = 'kalin' | 'italik' | 'baslik' | 'alinti';

export function bicimlendir(metin: string, { bas, son }: Secim, bicim: Bicim): Duzenleme {
  if (bicim === 'kalin' || bicim === 'italik') {
    const isaret = bicim === 'kalin' ? '**' : '*';
    const boyut = isaret.length;
    if (bas >= boyut && metin.slice(bas - boyut, bas) === isaret && metin.slice(son, son + boyut) === isaret) {
      return { metin: metin.slice(0, bas - boyut) + metin.slice(bas, son) + metin.slice(son + boyut),
        bas: bas - boyut, son: son - boyut };
    }
    return { metin: metin.slice(0, bas) + isaret + metin.slice(bas, son) + isaret + metin.slice(son),
      bas: bas + boyut, son: son + boyut };
  }

  const satirBasi = bas === 0 ? 0 : metin.lastIndexOf('\n', bas - 1) + 1;
  const bitis = metin.indexOf('\n', son > bas && metin[son - 1] === '\n' ? son - 1 : son);
  const satirSonu = bitis === -1 ? metin.length : bitis;
  const isaret = bicim === 'baslik' ? '## ' : '> ';
  const satirlar = metin.slice(satirBasi, satirSonu).split('\n');
  const kaldir = satirlar.every((satir) => satir.startsWith(isaret));
  const sonuc = satirlar.map((satir) => (
    kaldir ? satir.slice(isaret.length) : isaret + (bicim === 'baslik' ? satir.replace(/^#{1,6} +/, '') : satir)
  )).join('\n');
  const kayma = sonuc.length - (satirSonu - satirBasi);
  const yeniSon = Math.max(satirBasi, son + kayma);
  return {
    metin: metin.slice(0, satirBasi) + sonuc + metin.slice(satirSonu),
    bas: bas === son ? yeniSon : satirBasi,
    son: yeniSon,
  };
}
