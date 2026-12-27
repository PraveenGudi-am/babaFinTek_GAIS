import { useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { RoutePath } from '../components/Layout';

type HomePageProps = {
  onNavigate: (path: RoutePath) => void;
};

const CHECKLIST_GROUPS = [
  {
    title: 'Business & Balance Sheet',
    items: [
      {
        num: '01',
        heading: 'Understand the business',
        text: 'If you cannot explain in two sentences how the company makes money, skip it. Avoid businesses you cannot follow through a full cycle.',
      },
      {
        num: '02',
        heading: 'Check the balance sheet',
        text: 'Low debt relative to equity, interest cover above 3x, and no rising pledge of promoter shares. Debt turns a bad year into permanent loss.',
      },
      {
        num: '03',
        heading: 'Insist on cash flow',
        text: 'Operating cash flow should broadly track reported profit over 3–5 years. Persistent gaps between profit and cash are a warning sign.',
      },
      {
        num: '04',
        heading: 'Look at return ratios',
        text: 'ROCE and ROE consistently above 15% through a cycle suggests real pricing power rather than a lucky year.',
      },
    ],
  },
  {
    title: 'Valuation & Sizing',
    items: [
      {
        num: '05',
        heading: 'Buy within a range, not at any price',
        text: 'Valuation is the risk you pay for. A good company bought at 60x earnings is a bad trade. Set a buy band and wait.',
      },
      {
        num: '06',
        heading: 'Size positions sensibly',
        text: 'No single stock should be able to damage your portfolio. Many investors cap any one idea at 5–10% of capital.',
      },
      {
        num: '07',
        heading: 'Decide your exit before you enter',
        text: 'Write down the target and stop loss at entry. A pre-committed exit removes emotion from the decision.',
      },
      {
        num: '08',
        heading: 'Stay liquid',
        text: 'Prefer stocks with real daily traded value. Illiquid small caps can trap you in a fall with no buyer.',
      },
    ],
  },
  {
    title: 'Discipline & Risk',
    items: [
      {
        num: '09',
        heading: 'Avoid the obvious traps',
        text: 'Penny stocks, circular shareholding, frequent auditor resignations, and companies that keep raising money without returns.',
      },
      {
        num: '10',
        heading: 'Diversify across sectors',
        text: 'Five banks are one bet, not five. Spread exposure across unrelated industries and market caps.',
      },
      {
        num: '11',
        heading: 'Track your own record',
        text: 'Log every entry, exit and reason. Reviewing your own history is the fastest way to improve.',
      },
      {
        num: '12',
        heading: 'Never invest borrowed money',
        text: 'Leverage converts a temporary drawdown into a permanent loss. Invest only what you can leave alone for years.',
      },
    ],
  },
];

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
                a stop loss, and the thesis behind it. Once a stock leaves its buying range it moves
                to history so the realised outcome stays transparent.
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

                <a
                  href="#checklist"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Read the checklist</span>
                </a>
              </div>
            </div>

            <figure className="lg:col-span-5 flex flex-col">
              <div className="relative flex-1 min-h-[260px] lg:min-h-[380px] rounded-lg overflow-hidden border border-line bg-surface-alt">
                {!imgFailed ? (
                  <img
                    src="/src/assets/images/editorial_research_desk_1798327091601.jpg"
                    alt="Sunlit equity research study desk with bound financial ledgers and broadsheet newspaper"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-surface-alt via-canvas to-accent-soft">
                    <BookOpen className="w-10 h-10 text-accent mb-3" />
                    <p className="font-display text-lg text-ink">BabaFintek Research</p>
                    <p className="text-xs text-muted mt-1">Disciplined buy-range equity notes</p>
                  </div>
                )}
              </div>
              <figcaption className="mt-2.5 text-xs text-muted">
                Every active recommendation is archived automatically once price moves above its buy band.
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
                Once a stock leaves its buy range it moves to history with the exit price, peak
                high reached, and realised return.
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

      {/* 12-Point Safe-Stock Checklist */}
      <section id="checklist" className="max-w-7xl mx-auto px-5 md:px-8 py-16">
        <div className="max-w-2xl mb-12">
          <h2 className="font-display text-3xl font-medium tracking-tight text-ink">
            Good practices for picking safer stocks with lower risk
          </h2>
          <p className="mt-3 text-base text-muted leading-relaxed">
            A twelve-point checklist worth running before you buy any equity, including our own
            published ideas.
          </p>
        </div>

        <div className="space-y-12">
          {CHECKLIST_GROUPS.map((group) => (
            <div key={group.title} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10">
              <div className="lg:col-span-3">
                <h3 className="font-display text-lg font-medium text-ink lg:sticky lg:top-24">
                  {group.title}
                </h3>
              </div>
              <div className="lg:col-span-9 divide-y divide-line border-t border-b border-line">
                {group.items.map((item) => (
                  <div
                    key={item.num}
                    className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline"
                  >
                    <div className="sm:col-span-5 flex items-baseline gap-3">
                      <span className="font-mono text-xs text-accent tabular-nums shrink-0">
                        {item.num}
                      </span>
                      <h4 className="text-sm font-semibold text-ink">{item.heading}</h4>
                    </div>
                    <p className="sm:col-span-7 text-sm text-muted leading-relaxed">{item.text}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pb-6">
        <div className="rounded-lg border border-line bg-surface p-8 md:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl font-medium text-ink">
              {user ? 'Review the live watchlist' : 'Create a free account to see the ideas'}
            </h2>
            <p className="mt-2 text-sm text-muted leading-relaxed">
              {user
                ? 'Explore active recommendations, price-range meters, sector exposure, and detailed stock notes.'
                : 'Recommendations and historical performance charts are visible to signed-in members only. Registration is free and takes a few seconds.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('/recommendations')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Open recommendations</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('/signup')}
                  className="px-5 py-2.5 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Create free account
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="px-4 py-2.5 text-sm font-medium rounded-md border border-line text-ink hover:bg-surface-alt transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
