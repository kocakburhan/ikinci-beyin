import { Navigate, Route, Routes } from 'react-router';
import { KaynakOkuyucu } from './okuyucu/KaynakOkuyucu';

export default function OkuyucuSayfasi() {
  return (
    <Routes>
      <Route index element={<Navigate to="/kutuphane" replace />} />
      <Route path="kaynak/:citekey" element={<KaynakOkuyucu />} />
      <Route path="*" element={<Navigate to="/kutuphane" replace />} />
    </Routes>
  );
}
