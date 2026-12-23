export function zamaniBicimle(unixSaniye: number): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(unixSaniye * 1000));
  } catch {
    return '';
  }
}
