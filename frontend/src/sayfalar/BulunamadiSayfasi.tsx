import { Link } from 'react-router';
import { Kart, Maskot } from '../bilesenler';

export default function BulunamadiSayfasi() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-10 sm:px-6">
      <Kart className="flex flex-col items-center gap-4 py-10 text-center">
        <Maskot hal="sasirmis" boyut={128} dekoratif />
        <h1 className="m-0 text-[26px] font-extrabold tracking-tight text-metin sm:text-[28px]">
          Bu sayfa bulunamadı
        </h1>
        <p className="m-0 max-w-md text-[15px] leading-relaxed text-ikincil">
          Aradığınız adres mevcut değil ya da taşınmış olabilir.
        </p>
        <Link
          to="/"
          className="mt-1 inline-flex min-h-[44px] items-center justify-center rounded-[14px] bg-bordo px-5 text-[15px] font-semibold text-bordo-uzeri no-underline hover:bg-bordo-hover hover:text-bordo-uzeri"
        >
          Ana sayfaya dön
        </Link>
      </Kart>
    </div>
  );
}
