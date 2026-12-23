const cizim: Record<string, string> = {
  savas:
    'M3 3l4 1 12 12-3 3L4 7Z M14 21l7-7 M18 18l4 4 M14 9l4-5 4-1-1 4-5 5 M9 14l-4 4 M3 14l7 7 M6 18l-4 4',
  olay: 'M5 22L5 3M5 5C10 -1 15 10 21 4V15C15 21 10 10 5 16',
  kisi: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21q0-8 8-8t8 8Z',
  kurum: 'M2 8L12 3L22 8Z M3 21H21 M4 18H20 M6 11v5m4-5v5m4-5v5m4-5v5',
};

export function simge(id: string) {
  const [, tip, odak] = id.split('-');
  const renk =
    tip === 'kisi' || tip === 'yonetim'
      ? '#23635b'
      : tip === 'kurum'
        ? '#735084'
        : tip === 'yer' && !odak
          ? '#493526'
          : '#902843';
  const r = tip === 'baslik' ? 10 : tip === 'sehir' ? 4 : odak ? 39 : tip === 'yer' ? 7 : 22;
  const tuval = document.createElement('canvas');
  tuval.width = tuval.height = r * 4;
  const c = tuval.getContext('2d')!;
  c.scale(2, 2);
  if (tip === 'baslik') {
    c.fillStyle = odak === 'odak' ? '#902843' : odak === 'gece' ? '#302a29' : '#fffaf2';
    c.beginPath();
    c.roundRect(0, 0, r * 2, r * 2, 7);
    c.fill();
    return c.getImageData(0, 0, tuval.width, tuval.height);
  }
  c.translate(r, r);
  function daire(yaricap: number, dolgu: string, kenar: string, kalinlik = 1) {
    c.beginPath();
    c.arc(0, 0, yaricap, 0, Math.PI * 2);
    c.fillStyle = dolgu;
    c.fill();
    c.strokeStyle = kenar;
    c.lineWidth = kalinlik;
    c.stroke();
  }
  if (tip === 'sehir') {
    const gece = odak === 'gece';
    daire(2, gece ? '#f5dfbc' : '#49301e', gece ? '#251e1c' : '#fff3da', 1);
    return c.getImageData(0, 0, tuval.width, tuval.height);
  }
  if (tip === 'yonetim') {
    c.setLineDash([4, 3]);
    daire(17, renk + '22', renk + 'aa', 2);
  } else {
    if (odak) {
      daire(37, renk + '19', renk);
      daire(30, '#fff4dca0', renk);
    }
    c.shadowBlur = 5;
    c.shadowColor = '#3a1e227a';
    c.shadowOffsetY = 3;
    daire(odak ? 24 : tip === 'yer' ? 3.5 : 17, renk, '#fff7df', 2);
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    if (cizim[tip]) {
      if (!odak) c.scale(0.78, 0.78);
      c.translate(-12, -12);
      c.lineCap = c.lineJoin = 'round';
      c.stroke(new Path2D(cizim[tip]));
    } else if (odak) daire(5, '#fff7df', '#fff7df');
  }
  return c.getImageData(0, 0, tuval.width, tuval.height);
}
