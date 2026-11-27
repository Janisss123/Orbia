import { Link } from 'react-router-dom';
import { Footer, Header, HowToPlayContent } from '@/components/Layout';
import { SectionTitle } from '@/components/Bits';

export default function HowToPlay() {
  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-2xl px-4 pt-4 sm:px-6">
        <div className="panel p-5 sm:p-7">
          <SectionTitle kicker="Rules">How to play ORBIA</SectionTitle>
          <HowToPlayContent />
          <div className="mt-6 text-center">
            <Link to="/play" className="btn btn-gold h-14 px-8 text-xl">
              Play daily
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
