import { afterEach, describe, expect, it } from 'vitest';
import { kapsayicidaAra } from './aramaMotoru';

function kapsayiciOlustur(html: string): HTMLElement {
  const kapsayici = document.createElement('div');
  kapsayici.innerHTML = html;
  document.body.appendChild(kapsayici);
  return kapsayici;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('kapsayicidaAra', () => {
  it('boş sorguda eşleşme döndürmez', () => {
    const kapsayici = kapsayiciOlustur('<div data-mesaj-id="1">Tımar</div>');
    expect(kapsayicidaAra(kapsayici, '')).toEqual([]);
    expect(kapsayicidaAra(kapsayici, '   ')).toEqual([]);
  });

  it('Türkçe katlamayla birden çok mesajda eşleşmeleri bulur', () => {
    const kapsayici = kapsayiciOlustur(`
      <div data-mesaj-id="1">Osmanlı’da Tımar düzeni</div>
      <div data-mesaj-id="2"><p>İSLAHAT Fermanı</p><p>ıslahat</p></div>
      <div data-mesaj-id="3">Tımar yok burada</div>
    `);

    const timar = kapsayicidaAra(kapsayici, 'timar');
    expect(timar.map((e) => e.mesajId)).toEqual([1, 3]);
    expect(timar.map((e) => e.aralik.toString())).toEqual(['Tımar', 'Tımar']);

    const islahat = kapsayicidaAra(kapsayici, 'islahat');
    expect(islahat.map((e) => e.mesajId)).toEqual([2, 2]);
    expect(islahat.map((e) => e.aralik.toString())).toEqual(['İSLAHAT', 'ıslahat']);
  });

  it('aynı mesajdaki bütün geçişleri sırayla döndürür', () => {
    const kapsayici = kapsayiciOlustur(`
      <div data-mesaj-id="10">Tımar ve tımar</div>
      <div data-mesaj-id="20"><span>TIMAR</span> ile <strong>Tımar</strong></div>
    `);

    const eslesmeler = kapsayicidaAra(kapsayici, 'TİMAR');
    expect(eslesmeler.map((e) => e.mesajId)).toEqual([10, 10, 20, 20]);
    expect(eslesmeler.map((e) => e.aralik.toString())).toEqual([
      'Tımar',
      'tımar',
      'TIMAR',
      'Tımar',
    ]);
    for (const eslesme of eslesmeler) {
      expect(eslesme.aralik.collapsed).toBe(false);
      expect(eslesme.aralik.startContainer.ownerDocument).toBe(document);
    }
  });

  it('iframe, button, form öğeleri, gizli ve görünmez metinleri atlar', () => {
    const kapsayici = kapsayiciOlustur(`
      <p>Tımar mesaj dışında</p>
      <div data-mesaj-id="1">
        <p>Görünür Tımar metni</p>
        <button type="button">Tımar düğmesi</button>
        <div aria-hidden="true">Tımar ekran okuyucuya kapalı</div>
        <div style="display: none">Tımar gizli</div>
        <div style="visibility: hidden">Tımar görünmez</div>
        <div style="opacity: 0">Tımar saydam</div>
        <div hidden>Tımar gizli öznitelik</div>
        <script>const x = 'Tımar';</script>
        <style>.x { content: 'Tımar'; }</style>
        <textarea>Tımar alanı</textarea>
        <div><input value="Tımar" aria-label="Tımar" /></div>
        <iframe title="HTML bloğu"></iframe>
        <p>Başka metin</p>
      </div>
      <div data-mesaj-id="2"><span aria-hidden="true">Tımar</span><span>Görünür <em>Tımar</em></span></div>
    `);

    const iframe = kapsayici.querySelector('iframe');
    const iframeIci = document.createElement('p');
    iframeIci.textContent = 'Tımar iframe içinde';
    iframe?.appendChild(iframeIci);

    const eslesmeler = kapsayicidaAra(kapsayici, 'timar');
    expect(eslesmeler.map((e) => e.mesajId)).toEqual([1, 2]);
    expect(eslesmeler.map((e) => e.aralik.toString())).toEqual(['Tımar', 'Tımar']);
    expect(eslesmeler[0].aralik.startContainer.parentElement?.textContent).toBe(
      'Görünür Tımar metni',
    );
    expect(eslesmeler[1].aralik.startContainer.parentElement?.tagName).toBe('EM');
  });

  it('geçersiz mesaj kimlikli ve mesaj dışı metinleri yok sayar', () => {
    const kapsayici = kapsayiciOlustur(`
      <div data-mesaj-id="abc">Tımar</div>
      <div data-mesaj-id="">Tımar</div>
      <div data-mesaj-id="7">Tımar</div>
      <span>Tımar mesaj kapsayıcısı dışında</span>
    `);

    const eslesmeler = kapsayicidaAra(kapsayici, 'timar');
    expect(eslesmeler.map((e) => e.mesajId)).toEqual([7]);
    expect(eslesmeler[0].aralik.toString()).toBe('Tımar');
  });

  it('DOM metnini değiştirmez (mark eklemez, innerHTML aynı kalır)', () => {
    const kapsayici = kapsayiciOlustur(`
      <div data-mesaj-id="1"><p>Osmanlı’da <strong>Tımar</strong> ve tımar düzeni</p></div>
      <div data-mesaj-id="2">İSLAHAT Fermanı</div>
    `);
    const oncekiHtml = kapsayici.innerHTML;
    const oncekiDugumler = Array.from(kapsayici.querySelectorAll('*'));
    const ilkMetinDugumu = kapsayici.querySelector('[data-mesaj-id="1"] p')?.firstChild;

    const eslesmeler = kapsayicidaAra(kapsayici, 'timar');
    expect(eslesmeler).toHaveLength(2);

    expect(kapsayici.innerHTML).toBe(oncekiHtml);
    expect(kapsayici.querySelector('mark')).toBeNull();
    expect(Array.from(kapsayici.querySelectorAll('*'))).toEqual(oncekiDugumler);
    expect(kapsayici.querySelector('[data-mesaj-id="1"] p')?.firstChild).toBe(
      ilkMetinDugumu,
    );
  });
});
