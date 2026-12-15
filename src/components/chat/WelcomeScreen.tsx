import React from 'react';
import { getLanguageConfig, STARTER_PROMPTS } from '../../data/languages';
import { LanguageCode, VesselClass } from '../../data/types';
import { WhaleTailEmblem } from './BrandArt';
import { Composer } from './Composer';

interface WelcomeScreenProps {
  language: LanguageCode;
  vessel: VesselClass;
  isBusy: boolean;
  onSend: (query: string) => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  language,
  vessel,
  isBusy,
  onSend,
}) => {
  const langCfg = getLanguageConfig(language);

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-14 pt-6 relative z-10">
      <div className="w-full max-w-[740px] flex flex-col items-center text-center orca-message-in">
        <div className="mb-4">
          <WhaleTailEmblem className="w-14 h-14 sm:w-16 sm:h-16 mx-auto" />
        </div>

        <h1 className="font-editorial text-3xl sm:text-[42px] leading-[1.16] font-normal tracking-[-0.015em] text-[var(--orca-ink)] max-w-[640px] [text-wrap:balance]">
          {langCfg.welcomeGreeting}
        </h1>

        <p className="mt-3.5 text-sm sm:text-[15.5px] leading-relaxed text-[var(--orca-muted)] max-w-[580px]">
          {langCfg.welcomeSubhead}
        </p>

        <div className="w-full mt-8 text-left">
          <Composer
            language={language}
            vessel={vessel}
            activeHarborName={null}
            disabled={isBusy}
            onSubmit={onSend}
            centered
          />
        </div>

        {/* 5 starter prompt pills below the centered composer */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 max-w-[740px]">
          {STARTER_PROMPTS.map((starter) => (
            <button
              key={starter.id}
              type="button"
              disabled={isBusy}
              onClick={() => onSend(starter.prompt)}
              className="orca-glass rounded-full px-3.5 py-2 text-xs sm:text-[13px] font-medium text-[var(--orca-body)] hover:text-[var(--orca-ink)] hover:-translate-y-0.5 hover:border-[var(--orca-cerulean)]/40 transition-all duration-200 orca-spring cursor-pointer whitespace-nowrap"
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
