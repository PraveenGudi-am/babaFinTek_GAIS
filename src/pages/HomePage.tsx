import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from '../components/BrandLogo';
import type { RoutePath } from '../components/Layout';
import editorialDeskImg from '../assets/images/editorial_research_desk_1798327091601.jpg';

type HomePageProps = {
  onNavigate: (path: RoutePath) => void;
};

export function HomePage({ onNavigate }: HomePageProps) {
  const { user } = useAuth();
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div>
      {/* Editorial Hero Split */}
      <section className="border-b border-line bg-surface">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-14 md:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-wider text-muted mb-4">
                Independent Equity Research · NSE &amp; BSE
              </p>
              <h1
                className="font-display font-medium tracking-tight text-ink leading-[1.08] max-w-2xl"
                style={{ fontSize: 'clamp(2.2rem, 4.2vw, 3.6rem)', textWrap: 'balance' }}
              >
                Indian stock ideas with a defined buy range, target and stop loss
              </h1>
              <p className="mt-6 text-base md:text-lg text-muted leading-relaxed max-w-[60ch]">
                Every idea is published with the price band we would accumulate in, a clear target,
                a stop loss, and the thesis behind it. Ideas stay active until the target is achieved,
                stop loss is hit, or horizon date is reached.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                {user ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('/recommendations')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>View active ideas</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('/signup')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Create free account</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('/checklist')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Read the checklist</span>
                </button>
              </div>
            </div>

            <figure className="lg:col-span-5 flex flex-col">
              <div className="relative flex-1 min-h-[260px] lg:min-h-[380px] rounded-lg overflow-hidden border border-line bg-surface-alt">
                {!imgFailed ? (
                  <img
                    src={editorialDeskImg}
                    alt="Sunlit equity research study desk with bound financial ledgers and broadsheet newspaper"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-10 text-center bg-[#0C1C2B]">
                    <BrandLogo
                      variant="full-dark"
                      alt="BabaFintek Research — Insight. Precision. Growth."
                      className="w-full max-w-[320px] h-auto mb-5"
                    />
                    <p className="text-xs text-slate-300">Disciplined buy-range equity notes</p>
                  </div>
                )}
              </div>
              <figcaption className="mt-2.5 text-xs text-muted">
                Recommendations stay active until the target is achieved, stop loss is hit, or the
                horizon date is reached.
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* 3-Column How It Works Strip */}
      <section className="border-b border-line bg-canvas">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
            <div className="flex flex-col gap-2">
              <span className="font-mono text-xs text-accent tabular-nums">01</span>
              <h2 className="font-display text-xl font-medium text-ink">Free account</h2>
              <p className="text-sm text-muted leading-relaxed">
                Sign up with Google or an email and password. No subscription fee, no payment card
                required.
              </p>
            </div>
            <div className="flex flex-col gap-2 md:border-l md:border-line md:pl-10">
              <span className="font-mono text-xs text-accent tabular-nums">02</span>
              <h2 className="font-display text-xl font-medium text-ink">Active ideas</h2>
              <p className="text-sm text-muted leading-relaxed">
                Inspect each stock’s buy range, live price position, upside to target, stop loss,
                and full research thesis.
              </p>
            </div>
            <div className="flex flex-col gap-2 md:border-l md:border-line md:pl-10">
              <span className="font-mono text-xs text-accent tabular-nums">03</span>
              <h2 className="font-display text-xl font-medium text-ink">Transparent history</h2>
              <p className="text-sm text-muted leading-relaxed">
                When a target is achieved, stop loss is hit, or the horizon date passes, the idea
                moves to history with its exit price and result.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Prominent Restrained Disclaimer */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pt-12">
        <div className="rounded-lg border border-warn/30 bg-warn-soft/75 dark:bg-warn-soft p-6 md:p-8">
          <h2 className="font-display text-xl font-medium text-ink">
            Read this first — important disclaimer
          </h2>
          <p className="mt-2 text-sm text-ink leading-relaxed max-w-3xl">
            <span className="font-semibold">
              BabaFintek Research is not a SEBI-registered investment adviser or research analyst.
            </span>{' '}
            The content on this site is for education and information only. It is not investment
            advice, a solicitation, or an offer to buy or sell any security.
          </p>
          <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 text-sm text-muted">
            <li>· Equity investing carries risk. You can lose part or all of your capital.</li>
            <li>· Past performance and historical hit rates do not guarantee future results.</li>
            <li>· We may hold, buy, or sell stocks discussed; positions can change without notice.</li>
            <li>· Prices, targets, and stop losses are opinions at writing, not guarantees.</li>
            <li>· Verify every number independently and consult a licensed adviser before acting.</li>
            <li>· Not registered with US SEC or German BaFin for cross-border advisory.</li>
          </ul>
        </div>
      </section>

      {/* Signature Closing Brand Banner */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pt-12 pb-6">
        <div className="rounded-xl bg-[#0C1C2B] ring-1 ring-white/10 p-8 md:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-5 flex items-center justify-center lg:justify-start lg:border-r lg:border-white/10 lg:pr-10">
            <BrandLogo
              variant="full-dark"
              alt="BabaFintek Research — Insight. Precision. Growth."
              className="h-20 sm:h-24 md:h-[108px]"
            />
          </div>

          <div className="lg:col-span-7 flex flex-col gap-6 text-center lg:text-left">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-medium text-white tracking-tight">
                {user ? 'Review the live watchlist' : 'Create a free account to see the ideas'}
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl mx-auto lg:mx-0">
                {user
                  ? 'Explore active recommendations, price-range meters, sector exposure, and detailed stock notes.'
                  : 'Recommendations and historical performance charts are visible to signed-in members only. Registration is free and takes a few seconds.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3">
              {user ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/recommendations')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#20C997] text-[#0C1C2B] hover:bg-[#38d9a9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Open recommendations</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate('/signup')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-[#20C997] text-[#0C1C2B] hover:bg-[#38d9a9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Create free account</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="px-4 py-2.5 text-sm font-medium rounded-md border border-white/25 text-white hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
