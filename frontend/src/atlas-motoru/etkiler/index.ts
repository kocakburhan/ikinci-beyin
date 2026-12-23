import './etkiler.css';
import type { EtkiKur } from '../kanca';
import { izKur } from './iz';
import { kureKur } from './kure';
import { mercekKur } from './mercek';
import { suluboyaKur } from './suluboya';

export const etkileriKur: EtkiKur = (harita, secenek, sahne) => {
  const suluboya = suluboyaKur(secenek, sahne);
  const kure = kureKur(harita, secenek);
  const iz = izKur(harita, secenek, sahne);
  const mercek = mercekKur(harita, secenek, sahne);

  return {
    suluboya: suluboya.suluboya,
    kadrajaGit: kure.kadrajaGit,
    izSur: iz.izSur,
    mercek: mercek.mercek,
    yokEt() {
      suluboya.yokEt();
      kure.yokEt();
      iz.yokEt();
      mercek.yokEt();
    },
  };
};
