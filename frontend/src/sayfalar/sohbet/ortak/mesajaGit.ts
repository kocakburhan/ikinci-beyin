/**
 * Sohbet ekranında her mesajın kapsayıcısı `data-mesaj-id="<id>"` taşır.
 * Bu yardımcı ilgili mesaja kaydırır ve kısa süre vurgular (`data-vurgulu` özniteliği).
 * Mesaj yüklü değilse false döner.
 */
export const MESAJ_ID_OZNITELIGI = 'data-mesaj-id';

export function mesajOgesi(kapsayici: ParentNode | null, mesajId: number): HTMLElement | null {
  if (!kapsayici) return null;
  return kapsayici.querySelector<HTMLElement>(`[${MESAJ_ID_OZNITELIGI}="${mesajId}"]`);
}

export function mesajaGit(kapsayici: ParentNode | null, mesajId: number, vurgula = true): boolean {
  const oge = mesajOgesi(kapsayici, mesajId);
  if (!oge) return false;
  const azHareket = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  oge.scrollIntoView?.({ block: 'center', behavior: azHareket ? 'auto' : 'smooth' });
  if (vurgula) {
    oge.setAttribute('data-vurgulu', '');
    window.setTimeout(() => oge.removeAttribute('data-vurgulu'), 2200);
  }
  return true;
}
