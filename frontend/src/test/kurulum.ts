import '@testing-library/jest-dom/vitest';

import { configure } from '@testing-library/react';

// Tüm takım paralel çalışırken yavaş makinede bekleme süresi yetmeyebiliyor.
configure({ asyncUtilTimeout: 4000 });

// Sohbete özel taslaklar sekme belleğinde tutulur; testler birbirine taslak taşımasın.
import { afterEach } from 'vitest';
import { taslaklariTemizle } from '../sayfalar/sohbet/duzen/taslakBellegi';

afterEach(() => {
  taslaklariTemizle();
});
