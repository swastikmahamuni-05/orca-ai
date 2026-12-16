import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { INDIAN_HARBORS } from '../../data/harbors';
import { getLanguageConfig } from '../../data/languages';
import { LanguageCode, VesselClass } from '../../data/types';
import { getUiStrings } from '../../data/uiStrings';
import { WhaleTailEmblem } from './BrandArt';
import { Composer } from './Composer';

interface WelcomeScreenProps {
  language: LanguageCode;
  vessel: VesselClass;
  isBusy: boolean;
  onSend: (query: string) => void;
}

const FEATURED_HARBORS = ['ratnagiri', 'mumbai', 'kochi', 'visakhapatnam', 'rameswaram'];

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  language,
  vessel,
  isBusy,
  onSend,
}) => {
  const langCfg = getLanguageConfig(language);
  const ui = getUiStrings(language);
  const prefersReduced = useReducedMotion();

  const quickHarbors = FEATURED_HARBORS.map((id) =>
    INDIAN_HARBORS.find((h) => h.id === id),
  ).filter((h): h is NonNullable<typeof h> => Boolean(h));

  const enterTransition = prefersReduced
    ? { duration: 0 }
    : { duration: 0.18, ease: [0.16, 1, 0.3, 1] as const };

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-10 pt-4 relative z-10 overflow-y-auto orca-scroll">
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={enterTransition}
        className="w-full max-w-[700px] flex flex-col items-center text-center"
      >
        <div className="mb-3">
          <WhaleTailEmblem className="w-12 h-12 sm:w-14 sm:h-14 mx-auto" />
        </div>

        <h1 className="font-editorial text-3xl sm:text-[40px] leading-[1.14] font-normal tracking-[-0.018em] text-[var(--orca-ink)] max-w-[600px] [text-wrap:balance]">
          {langCfg.welcomeGreeting}
        </h1>

        <p className="mt-2.5 text-sm sm:text-[15px] leading-relaxed text-[var(--orca-muted)] max-w-[520px]">
          {langCfg.welcomeSubhead}
        </p>

        {/* Centered Interactive Composer */}
        <div className="w-full mt-7 text-left">
          <Composer
            language={language}
            vessel={vessel}
            activeHarborName={null}
            disabled={isBusy}
            onSubmit={onSend}
            centered
          />
        </div>

        {/* Quiet Quick-Harbor Links */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-[var(--orca-muted)]">
          {quickHarbors.map((harbor) => (
            <button
              key={harbor.id}
              type="button"
              disabled={isBusy}
              onClick={() =>
                onSend(`Is it safe to depart ${harbor.name} tomorrow morning?`)
              }
              className="hover:text-[var(--orca-cerulean)] transition-colors cursor-pointer whitespace-nowrap"
            >
              {harbor.name}
            </button>
          ))}
        </div>

        {/* 3 Concise Starter Suggestions (Zero Subtitle Clutter) */}
        <div className="w-full mt-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
          {ui.starterCards.slice(0, 3).map((card) => (
            <button
              key={card.id}
              type="button"
              disabled={isBusy}
              onClick={() => onSend(card.prompt)}
              className="orca-glass rounded-xl px-3.5 py-3 flex items-start justify-between gap-2 hover:border-[var(--orca-cerulean)]/45 hover:-translate-y-0.5 transition-all duration-150 orca-spring cursor-pointer group"
            >
              <span className="text-[12.5px] leading-snug font-medium text-[var(--orca-ink)] group-hover:text-[var(--orca-cerulean)] transition-colors">
                {card.title}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--orca-muted)] group-hover:text-[var(--orca-cerulean)] shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  );
};
