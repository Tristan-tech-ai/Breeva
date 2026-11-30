import { Link } from 'react-router-dom';
import { NoIndex } from '../components/Seo';

/** M-F41 (uji akun di Chrome, 1 Des): an unknown address rendered nothing, a white page with no way back. */
export default function TidakDitemukanPage() {
  return (
    <div className="gradient-mesh-bg min-h-screen px-4 py-16">
      <title>Halaman tidak ditemukan | Breeva</title>
      <NoIndex />
      <div className="mx-auto max-w-md rounded-2xl bg-white p-6 text-center shadow-sm dark:bg-gray-900" data-tidak-ditemukan>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Halaman tidak ditemukan</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          Alamat ini tidak ada di Breeva. Mungkin salah ketik, atau tautannya sudah lama.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link to="/home" className="inline-flex min-h-11 items-center rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white">Ke Beranda</Link>
          <Link to="/peta" className="inline-flex min-h-11 items-center rounded-full bg-gray-100 px-5 text-sm font-semibold text-gray-900 dark:bg-gray-800 dark:text-white">Buka Peta Udara</Link>
        </div>
      </div>
    </div>
  );
}
