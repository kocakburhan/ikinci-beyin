import { describe, expect, it } from 'vitest';
import type { Proje } from '../../api';
import { hizliEkleAyristir } from './hizliEkleAyristir';

// 2026-12-10 = Perşembe
const BUGUN = '2026-12-10';

const PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'tez-timar',
    ad: 'Tımar Sistemi Tezi',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'balkan-blog',
    ad: 'Balkan Yazıları',
    tur: 'icerik',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
];

describe('hizliEkleAyristir', () => {
  it('1. düz metni görev olarak döner', () => {
    const s = hizliEkleAyristir('Mohaç bölümünü oku', BUGUN, PROJELER);
    expect(s.tur).toBe('gorev');
    expect(s.baslik).toBe('Mohaç bölümünü oku');
    expect(s.gun).toBeNull();
    expect(s.saat).toBeNull();
    expect(s.bitisSaati).toBeNull();
    expect(s.sure).toBeNull();
    expect(s.tekrar).toBeNull();
    expect(s.proje).toBeNull();
    expect(s.parcalar).toEqual([]);
  });

  it('2. "bugün" ifadesini çözümler', () => {
    const s = hizliEkleAyristir('bugün notları düzenle', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-10');
    expect(s.baslik).toBe('notları düzenle');
    expect(s.parcalar).toEqual([{ tur: 'gun', metin: 'Perşembe 10 Aralık' }]);
  });

  it('3. "yarın" ifadesini çözümler', () => {
    const s = hizliEkleAyristir('Yarın makale özeti çıkar', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-11');
    expect(s.baslik).toBe('makale özeti çıkar');
    expect(s.parcalar).toEqual([{ tur: 'gun', metin: 'Cuma 11 Aralık' }]);
  });

  it('4. "öbür gün" ifadesini çözümler', () => {
    const s = hizliEkleAyristir('öbür gün kütüphaneye git', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-12');
    expect(s.baslik).toBe('kütüphaneye git');
  });

  it('5. "yarından sonra" ifadesini çözümler', () => {
    const s = hizliEkleAyristir('Yarından sonra kaynakça kontrolü', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-12');
    expect(s.baslik).toBe('kaynakça kontrolü');
  });

  it('6. bugün o günse gün adını BUGÜN kabul eder (Perşembe)', () => {
    const s = hizliEkleAyristir('perşembe hocaya e-posta', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-10');
    expect(s.baslik).toBe('hocaya e-posta');
    expect(s.parcalar[0]).toEqual({ tur: 'gun', metin: 'Perşembe 10 Aralık' });
  });

  it('7. haftanın ilerleyen gün adını aynı haftaya çözer (cuma)', () => {
    const s = hizliEkleAyristir('Cuma sunum hazırla', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-11');
    expect(s.baslik).toBe('sunum hazırla');
  });

  it('8. haftanın geçmiş gün adını gelecek haftaya çözer (pazartesi)', () => {
    const s = hizliEkleAyristir('pazartesi arşiv taraması', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-14');
    expect(s.baslik).toBe('arşiv taraması');
  });

  it('9. gün kısaltmalarını çözümler (pzt, sal, çar, per, cum, cmt, paz)', () => {
    expect(hizliEkleAyristir('pzt oku', BUGUN, PROJELER).gun).toBe('2026-12-14');
    expect(hizliEkleAyristir('sal oku', BUGUN, PROJELER).gun).toBe('2026-12-15');
    expect(hizliEkleAyristir('çar oku', BUGUN, PROJELER).gun).toBe('2026-12-16');
    expect(hizliEkleAyristir('per oku', BUGUN, PROJELER).gun).toBe('2026-12-10');
    expect(hizliEkleAyristir('cum oku', BUGUN, PROJELER).gun).toBe('2026-12-11');
    expect(hizliEkleAyristir('cmt oku', BUGUN, PROJELER).gun).toBe('2026-12-12');
    expect(hizliEkleAyristir('paz oku', BUGUN, PROJELER).gun).toBe('2026-12-13');
  });

  it('10. "haftaya <gün>" gelecek haftanın o gününü verir (bugün o gün olsa bile)', () => {
    const s1 = hizliEkleAyristir('haftaya perşembe sınav tekrarı', BUGUN, PROJELER);
    expect(s1.gun).toBe('2026-12-17');
    expect(s1.baslik).toBe('sınav tekrarı');

    const s2 = hizliEkleAyristir('haftaya pzt toplantı', BUGUN, PROJELER);
    expect(s2.gun).toBe('2026-12-14');

    const s3 = hizliEkleAyristir('haftaya pazar dinlenme', BUGUN, PROJELER);
    expect(s3.gun).toBe('2026-12-20');
  });

  it('11. "12 ocak" geçmişte kaldığı için yıl dönümüyle gelecek yıla gider', () => {
    const s = hizliEkleAyristir('12 ocak vize hazırlığı', BUGUN, PROJELER);
    expect(s.gun).toBe('2027-01-12');
    expect(s.baslik).toBe('vize hazırlığı');
    expect(s.parcalar).toEqual([{ tur: 'gun', metin: 'Salı 12 Ocak 2027' }]);
  });

  it('12. "18 aralık" bu yıl içinde kalır', () => {
    const s = hizliEkleAyristir('18 aralık teslim taslağı', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-18');
    expect(s.parcalar).toEqual([{ tur: 'gun', metin: 'Cuma 18 Aralık' }]);
  });

  it('13. "12 ocak 2027" açık yılı çözümler', () => {
    const s = hizliEkleAyristir('12 Ocak 2027 tez teslimi', BUGUN, PROJELER);
    expect(s.gun).toBe('2027-01-12');
    expect(s.baslik).toBe('tez teslimi');
  });

  it('14. "12.01" noktalı tarihi yıl dönümüyle çözümler (saat sanmaz)', () => {
    const s = hizliEkleAyristir('12.01 kaynak taraması', BUGUN, PROJELER);
    expect(s.gun).toBe('2027-01-12');
    expect(s.saat).toBeNull();
    expect(s.baslik).toBe('kaynak taraması');
  });

  it('15. "12/01" eğik çizgili tarihi çözümler', () => {
    const s = hizliEkleAyristir('12/01 seminer notları', BUGUN, PROJELER);
    expect(s.gun).toBe('2027-01-12');
    expect(s.baslik).toBe('seminer notları');
  });

  it('16. "12.01.2027" tam noktalı tarihi çözümler', () => {
    const s = hizliEkleAyristir('12.01.2027 final sınavı', BUGUN, PROJELER);
    expect(s.gun).toBe('2027-01-12');
    expect(s.saat).toBeNull();
    expect(s.baslik).toBe('final sınavı');
  });

  it('17. geçersiz tarihi (31 şubat) yok sayar ve başlıkta bırakır', () => {
    const s = hizliEkleAyristir('31 şubat garip not', BUGUN, PROJELER);
    expect(s.gun).toBeNull();
    expect(s.baslik).toBe('31 şubat garip not');
  });

  it('18. "14:00" iki noktalı saati çözümler', () => {
    const s = hizliEkleAyristir('hocayla görüşme 14:00', BUGUN, PROJELER);
    expect(s.saat).toBe('14:00');
    expect(s.tur).toBe('gorev');
    expect(s.baslik).toBe('hocayla görüşme');
    expect(s.parcalar).toEqual([{ tur: 'saat', metin: '14:00' }]);
  });

  it('19. "14.30" noktalı saati çözümler', () => {
    const s = hizliEkleAyristir('14.30 okuma', BUGUN, PROJELER);
    expect(s.saat).toBe('14:30');
    expect(s.gun).toBeNull();
    expect(s.baslik).toBe('okuma');
  });

  it('20. "saat 14" ön ekli saati çözümler', () => {
    const s = hizliEkleAyristir('yarın saat 14 kütüphane', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-11');
    expect(s.saat).toBe('14:00');
    expect(s.baslik).toBe('kütüphane');
  });

  it('21. saat eklerini çözümler (14\'te, 14’de, 14:30\'da)', () => {
    const s1 = hizliEkleAyristir("14'te danışman görüşmesi", BUGUN, PROJELER);
    expect(s1.saat).toBe('14:00');
    expect(s1.baslik).toBe('danışman görüşmesi');

    const s2 = hizliEkleAyristir('14’de arşiv ziyareti', BUGUN, PROJELER);
    expect(s2.saat).toBe('14:00');
    expect(s2.baslik).toBe('arşiv ziyareti');

    const s3 = hizliEkleAyristir("14:30'da seminer", BUGUN, PROJELER);
    expect(s3.saat).toBe('14:30');
    expect(s3.baslik).toBe('seminer');
  });

  it('22. saat aralığını çözümler ve türü etkinlik yapar ("10:00-12:00")', () => {
    const s = hizliEkleAyristir('salı 10:00-12:00 Osmanlı Tarihi dersi', BUGUN, PROJELER);
    expect(s.tur).toBe('etkinlik');
    expect(s.gun).toBe('2026-12-15');
    expect(s.saat).toBe('10:00');
    expect(s.bitisSaati).toBe('12:00');
    expect(s.baslik).toBe('Osmanlı Tarihi dersi');
    expect(s.parcalar.some((p) => p.tur === 'saat' && p.metin === '10:00–12:00')).toBe(true);
  });

  it('23. süre kalıplarını çözümler ("2 saat", "1,5 saat", "90 dk", "45 dakika", "1 sa 30 dk")', () => {
    expect(hizliEkleAyristir('okuma 2 saat', BUGUN, PROJELER)).toMatchObject({
      sure: 120,
      baslik: 'okuma',
      parcalar: [{ tur: 'sure', metin: '2 sa' }],
    });
    expect(hizliEkleAyristir('tez yazımı 1,5 saat', BUGUN, PROJELER)).toMatchObject({
      sure: 90,
      baslik: 'tez yazımı',
      parcalar: [{ tur: 'sure', metin: '1 sa 30 dk' }],
    });
    expect(hizliEkleAyristir('kart tekrarı 90 dk', BUGUN, PROJELER)).toMatchObject({
      sure: 90,
      baslik: 'kart tekrarı',
    });
    expect(hizliEkleAyristir('özet 45 dakika', BUGUN, PROJELER)).toMatchObject({
      sure: 45,
      baslik: 'özet',
      parcalar: [{ tur: 'sure', metin: '45 dk' }],
    });
    expect(hizliEkleAyristir('çalışma 1 sa 30 dk', BUGUN, PROJELER)).toMatchObject({
      sure: 90,
      baslik: 'çalışma',
      parcalar: [{ tur: 'sure', metin: '1 sa 30 dk' }],
    });
  });

  it('24. tekrar kalıplarını çözümler ve türü etkinlik yapar', () => {
    const g = hizliEkleAyristir('her gün sabah tekrarı 08:30', BUGUN, PROJELER);
    expect(g.tur).toBe('etkinlik');
    expect(g.tekrar).toBe('gunluk');
    expect(g.saat).toBe('08:30');
    expect(g.baslik).toBe('sabah tekrarı');

    const h = hizliEkleAyristir('her hafta bölüm toplantısı', BUGUN, PROJELER);
    expect(h.tur).toBe('etkinlik');
    expect(h.tekrar).toBe('haftalik');

    const ih = hizliEkleAyristir('iki haftada bir tez değerlendirme', BUGUN, PROJELER);
    expect(ih.tur).toBe('etkinlik');
    expect(ih.tekrar).toBe('iki-haftalik');
    expect(ih.parcalar).toEqual([{ tur: 'tekrar', metin: 'İki haftada bir' }]);

    const a = hizliEkleAyristir('her ay kütüphane iade kontrolü', BUGUN, PROJELER);
    expect(a.tur).toBe('etkinlik');
    expect(a.tekrar).toBe('aylik');
  });

  it('25. "her salı" haftalık tekrar + salının gelecek tarihini verir', () => {
    const s = hizliEkleAyristir('her salı 10:00 Osmanlı Tarihi dersi', BUGUN, PROJELER);
    expect(s.tur).toBe('etkinlik');
    expect(s.tekrar).toBe('haftalik');
    expect(s.gun).toBe('2026-12-15');
    expect(s.saat).toBe('10:00');
    expect(s.baslik).toBe('Osmanlı Tarihi dersi');
    expect(s.parcalar).toEqual([
      { tur: 'tekrar', metin: 'Her salı' },
      { tur: 'saat', metin: '10:00' },
    ]);
  });

  it('26. proje #etiket eşleşmesini (ön ek ve tam ad) çözümler', () => {
    const s1 = hizliEkleAyristir('bölüm özeti #osmanli', BUGUN, PROJELER);
    expect(s1.proje).toBe('osmanli-tarihi-2');
    expect(s1.baslik).toBe('bölüm özeti');
    expect(s1.parcalar).toEqual([{ tur: 'proje', metin: '#osmanli' }]);

    const s2 = hizliEkleAyristir('dipnot kontrolü #tez-timar', BUGUN, PROJELER);
    expect(s2.proje).toBe('tez-timar');
    expect(s2.baslik).toBe('dipnot kontrolü');
  });

  it('27. eşleşmeyen #etiket başlıkta kalır', () => {
    const s = hizliEkleAyristir('notları düzenle #bilinmeyen', BUGUN, PROJELER);
    expect(s.proje).toBeNull();
    expect(s.baslik).toBe('notları düzenle #bilinmeyen');
    expect(s.parcalar).toEqual([]);
  });

  it('28. "hedef:" ön ekini hedef türüne çevirir', () => {
    const s = hizliEkleAyristir('Hedef: 12 makale özeti #tez-timar', BUGUN, PROJELER);
    expect(s.tur).toBe('hedef');
    expect(s.baslik).toBe('12 makale özeti');
    expect(s.proje).toBe('tez-timar');
  });

  it('29. belirsiz tek sayıları saat saymaz', () => {
    const s1 = hizliEkleAyristir('3 makale oku', BUGUN, PROJELER);
    expect(s1.saat).toBeNull();
    expect(s1.gun).toBeNull();
    expect(s1.baslik).toBe('3 makale oku');

    const s2 = hizliEkleAyristir('14. bölümü özetle', BUGUN, PROJELER);
    expect(s2.saat).toBeNull();
    expect(s2.baslik).toBe('14. bölümü özetle');
  });

  it('30. büyük/küçük harf ve şapka duyarsız çalışır', () => {
    const s = hizliEkleAyristir('YARIN SAAT 15:00 Târih okuması 1 SAAT #OSMANLİ', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-11');
    expect(s.saat).toBe('15:00');
    expect(s.sure).toBe(60);
    expect(s.proje).toBe('osmanli-tarihi-2');
    expect(s.baslik).toBe('Târih okuması');
  });

  it('31. tüm bileşenlerin bir arada olduğu cümlede parçaları sırasıyla döner', () => {
    const s = hizliEkleAyristir('perşembe 14:00 hocayla görüşme 1 saat #osmanli', BUGUN, PROJELER);
    expect(s.tur).toBe('gorev');
    expect(s.baslik).toBe('hocayla görüşme');
    expect(s.gun).toBe('2026-12-10');
    expect(s.saat).toBe('14:00');
    expect(s.sure).toBe(60);
    expect(s.proje).toBe('osmanli-tarihi-2');
    expect(s.parcalar).toEqual([
      { tur: 'gun', metin: 'Perşembe 10 Aralık' },
      { tur: 'saat', metin: '14:00' },
      { tur: 'sure', metin: '1 sa' },
      { tur: 'proje', metin: '#osmanli' },
    ]);
  });

  it('32. 14.00 noktalı tam saati tarih değil saat olarak çözer', () => {
    const s = hizliEkleAyristir('yarın 14.00 görüşme', BUGUN, PROJELER);
    expect(s.gun).toBe('2026-12-11');
    expect(s.saat).toBe('14:00');
    expect(s.baslik).toBe('görüşme');
  });
});
