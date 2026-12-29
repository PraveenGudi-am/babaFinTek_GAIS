import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { RoutePath } from '../components/Layout';

type ChecklistPageProps = {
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

export function ChecklistPage({ onNavigate }: ChecklistPageProps) {
  const { user } = useAuth();

  return (
    <div>
      {/* Page Header */}
      <section className="border-b border-line bg-surface">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-10 md:py-14">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition-colors mb-5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to home</span>
          </button>
          <p className="text-xs font-medium tracking-wider text-muted mb-3">
            Risk Framework · 12-Point Guide
          </p>
          <h1
            className="font-display font-medium tracking-tight text-ink leading-[1.12] max-w-2xl"
            style={{ fontSize: 'clamp(1.9rem, 3.4vw, 2.75rem)', textWrap: 'balance' }}
          >
            Good practices for picking safer stocks with lower risk
          </h1>
          <p className="mt-4 text-base text-muted leading-relaxed max-w-2xl">
            A twelve-point checklist worth running before you buy any equity, including our own
            published ideas.
          </p>
        </div>
      </section>

      {/* 12-Point Safe-Stock Checklist */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 py-14 md:py-16">
        <div className="space-y-12">
          {CHECKLIST_GROUPS.map((group) => (
            <div key={group.title} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10">
              <div className="lg:col-span-3">
                <h2 className="font-display text-lg font-medium text-ink lg:sticky lg:top-24">
                  {group.title}
                </h2>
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
                      <h3 className="text-sm font-semibold text-ink">{item.heading}</h3>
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
              {user ? 'Put the checklist to work' : 'Ready to review active ideas?'}
            </h2>
            <p className="mt-2 text-sm text-muted leading-relaxed">
              {user
                ? 'Evaluate current buy-range recommendations against these twelve checks before deciding.'
                : 'Create a free account to inspect active recommendations, defined buy ranges, and historical outcomes.'}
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
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Create free account</span>
                  <ArrowRight className="w-4 h-4" />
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
