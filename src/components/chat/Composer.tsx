import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, MicOff } from 'lucide-react';
import { getLanguageConfig } from '../../data/languages';
import { LanguageCode, VesselClass } from '../../data/types';

interface ComposerProps {
  language: LanguageCode;
  vessel: VesselClass;
  activeHarborName: string | null;
  disabled: boolean;
  onSubmit: (query: string) => void;
  centered?: boolean;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const Composer: React.FC<ComposerProps> = ({
  language,
  vessel,
  activeHarborName,
  disabled,
  onSubmit,
  centered = false,
}) => {
  const [value, setValue] = useState('');
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const langCfg = getLanguageConfig(language);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleToggleVoice = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecCtor =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (!SpeechRecCtor || typeof SpeechRecCtor !== 'function') {
      return;
    }

    try {
      const rec = new (SpeechRecCtor as new () => SpeechRecognitionInstance)();
      rec.lang = langCfg.speechLocale;
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0]?.transcript ?? '';
        }
        setValue(transcript.trim());
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  };

  const handleSend = () => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    onSubmit(trimmed);
    setValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setValue(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
  };

  const hasSpeechSupport =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
        (window as unknown as Record<string, unknown>).webkitSpeechRecognition,
    );

  return (
    <div
      className={`orca-glass rounded-2xl transition-all duration-150 orca-spring focus-within:ring-2 focus-within:ring-[var(--orca-cerulean)]/35 ${
        centered ? 'p-3.5 sm:p-4' : 'p-2.5 sm:p-3'
      }`}
    >
      <textarea
        ref={textareaRef}
        rows={centered ? 2 : 1}
        value={value}
        onChange={handleInput}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder={langCfg.composerPlaceholder}
        aria-label="Ask ORCA a marine intelligence question"
        className="w-full resize-none bg-transparent border-0 outline-none text-[15px] leading-relaxed text-[var(--orca-ink)] placeholder:text-[var(--orca-muted)] px-2 pt-1 max-h-[148px]"
      />
      <div className="flex items-center justify-between gap-2 pt-2 px-1">
        <div className="flex items-center gap-2 text-[11.5px] text-[var(--orca-muted)] truncate">
          <span className="truncate font-medium text-[var(--orca-body)]">{vessel.shortName}</span>
          {activeHarborName && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{activeHarborName}</span>
            </>
          )}
          {isListening && (
            <span className="font-mono-data text-[var(--orca-coral)] font-medium">
              · Listening…
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasSpeechSupport && (
            <button
              type="button"
              onClick={handleToggleVoice}
              disabled={disabled}
              title={
                isListening
                  ? `Stop listening (${langCfg.speechLocale})`
                  : `Speak your question (${langCfg.speechLocale})`
              }
              aria-label={isListening ? 'Stop voice input' : 'Speak your question'}
              className={`h-9 px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                isListening
                  ? 'bg-[var(--orca-coral)] text-white'
                  : 'text-[var(--orca-body)] bg-[var(--orca-seafoam)]/55 dark:bg-[#0B172A]/60 border border-[var(--orca-glass-border)] hover:text-[var(--orca-ink)] hover:border-[var(--orca-cerulean)]/45'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 shrink-0 text-[var(--orca-cerulean)]" />}
              <span className="hidden sm:inline">{isListening ? 'Stop' : 'Speak'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSend}
            disabled={disabled || !value.trim()}
            aria-label="Send query"
            className="h-9 px-3.5 rounded-lg flex items-center justify-center gap-1.5 text-sm font-medium text-white bg-[var(--orca-cerulean)] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
