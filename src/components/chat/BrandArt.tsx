import React from 'react';

interface WhaleEmblemProps {
  className?: string;
}

/**
 * Crisp contour whale-tail emblem inspired by the contour line-art whale tail
 * emerging from layered seafoam wave currents.
 */
export const WhaleTailEmblem: React.FC<WhaleEmblemProps> = ({ className = 'w-8 h-8' }) => {
  return (
    <svg
      viewBox="0 0 120 110"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Seafoam crescent wave cradle */}
      <path
        d="M11 66C22 86 43 97 64 96C87 95 106 80 111 58C107 62 103 63 102 55C101 49 95 49 93 56C90 65 81 74 71 75C65 76 63 72 58 74C50 78 39 76 31 68C25 62 17 61 11 66Z"
        fill="currentColor"
        className="text-[#8AC4D6]/25 dark:text-[#38BDF8]/18"
      />
      <path
        d="M14 68C25 84 44 93 64 92C85 91 103 77 108 57"
        stroke="currentColor"
        className="text-[#6EB2C8] dark:text-[#38BDF8]/75"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M21 73C33 85 49 90 66 88C83 86 97 75 103 60"
        stroke="currentColor"
        className="text-[#8AC4D6] dark:text-[#38BDF8]/55"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M27 67C35 74 47 77 58 73C64 71 70 74 78 70C86 66 93 58 96 51"
        stroke="currentColor"
        className="text-[#5CA5BE] dark:text-[#7DD3FC]/70"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Whale tail primary silhouette */}
      <path
        d="M52 80C54 66 56 54 55 45C49 38 35 34 25 22C22 18 20 14 21 12C25 17 34 20 43 21C52 22 57 27 60 35C63 27 68 22 77 21C86 20 95 17 99 12C100 14 98 18 95 22C85 34 71 38 65 45C64 54 66 66 68 80C63 82 57 82 52 80Z"
        fill="currentColor"
        className="text-[#162A4C] dark:text-[#E2EFFC]"
      />

      {/* Inner topographic contour flow-lines */}
      <path
        d="M26 17C34 24 46 25 53 31C57 35 58 43 58 54C58 64 57 73 56 79"
        stroke="currentColor"
        className="text-[#FAF9F6] dark:text-[#07101E]"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="M32 23C40 28 48 31 53 37C55 41 55 49 54 58"
        stroke="currentColor"
        className="text-[#FAF9F6] dark:text-[#07101E]"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path
        d="M94 17C86 24 74 25 67 31C63 35 62 43 62 54C62 64 63 73 64 79"
        stroke="currentColor"
        className="text-[#FAF9F6] dark:text-[#07101E]"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="M88 23C80 28 72 31 67 37C65 41 65 49 66 58"
        stroke="currentColor"
        className="text-[#FAF9F6] dark:text-[#07101E]"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <path
        d="M60 40C60 52 60 66 60 79"
        stroke="currentColor"
        className="text-[#8AC4D6] dark:text-[#1982C4]"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
};

/**
 * Ambient drifting ocean orbs + translucent paper-cut layered ocean-wave SVG
 * anchored in the bottom-right corner (inspired by the paper-cut underwater ocean art).
 */
export const OceanAmbientBackdrop: React.FC = () => {
  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden select-none z-0"
      aria-hidden="true"
    >
      {/* Subtle drifting frosted-glass ocean orbs */}
      <div
        className="orca-orb-a absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full blur-3xl opacity-70"
        style={{ background: 'radial-gradient(circle, var(--orca-orb-1) 0%, transparent 70%)' }}
      />
      <div
        className="orca-orb-b absolute top-1/3 right-[-120px] w-[560px] h-[560px] rounded-full blur-3xl opacity-65"
        style={{ background: 'radial-gradient(circle, var(--orca-orb-2) 0%, transparent 72%)' }}
      />
      <div
        className="orca-orb-a absolute bottom-[-160px] left-1/4 w-[440px] h-[440px] rounded-full blur-3xl opacity-55"
        style={{ background: 'radial-gradient(circle, var(--orca-orb-3) 0%, transparent 70%)' }}
      />

      {/* Layered paper-cut translucent ocean wave art in bottom-right */}
      <svg
        viewBox="0 0 640 420"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="absolute bottom-0 right-0 w-[440px] sm:w-[540px] lg:w-[620px] h-auto opacity-[0.22] dark:opacity-[0.18] transition-opacity duration-500"
      >
        {/* Outer seafoam translucent wave */}
        <path
          d="M640 420H120C165 372 225 362 288 334C344 309 378 242 436 202C498 159 565 110 640 42V420Z"
          fill="#8AC4D6"
          fillOpacity="0.45"
        />
        {/* Mid cerulean paper-cut wave */}
        <path
          d="M640 420H210C258 378 310 364 365 330C424 294 452 224 512 180C556 147 600 120 640 88V420Z"
          fill="#1982C4"
          fillOpacity="0.38"
        />
        {/* Deep abyssal wave layer */}
        <path
          d="M640 420H320C362 384 415 364 468 326C514 293 552 238 602 204C616 194 628 186 640 178V420Z"
          fill="#162A4C"
          fillOpacity="0.52"
        />
        {/* Contour highlights */}
        <path
          d="M170 402C225 368 278 352 332 318C388 282 426 220 492 178C544 145 592 108 638 66"
          stroke="#E8F4F6"
          strokeOpacity="0.7"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M276 410C330 374 388 355 442 315C494 277 536 226 616 172"
          stroke="#7DD3FC"
          strokeOpacity="0.45"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Warm coral pelagic fish silhouettes echoing reference art */}
        <g opacity="0.78">
          <path
            d="M466 286C482 276 502 276 516 287C502 296 482 296 466 286Z"
            fill="#E87A5D"
          />
          <path d="M514 287L528 279L524 287L528 295L514 287Z" fill="#E87A5D" />
          <path
            d="M542 234C554 226 570 227 580 236C569 243 554 242 542 234Z"
            fill="#F08A6C"
            fillOpacity="0.85"
          />
          <path d="M578 236L589 229L586 236L589 242L578 236Z" fill="#F08A6C" fillOpacity="0.85" />
        </g>
        {/* Subtle seafoam bubbles */}
        <circle cx="418" cy="248" r="5" fill="#E8F4F6" fillOpacity="0.7" />
        <circle cx="436" cy="232" r="3" fill="#E8F4F6" fillOpacity="0.6" />
        <circle cx="512" cy="196" r="4" fill="#E8F4F6" fillOpacity="0.55" />
        <circle cx="352" cy="340" r="6" fill="#E8F4F6" fillOpacity="0.5" />
      </svg>
    </div>
  );
};
