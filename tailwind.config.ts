import type { Config } from 'tailwindcss';

/** Neutrals flip with the phone's light or dark setting. See app/globals.css. */
const neutral = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/verdict.ts'],
  theme: {
    extend: {
      colors: {
        ground: neutral('ground'),
        raised: neutral('raised'),
        line: neutral('line'),
        text: neutral('text'),
        soft: neutral('soft'),
        // Fluorescent price-sticker colors. Each has one meaning, always sits
        // behind black text, and is never used as a text color.
        lemon: '#ffe500', // your price
        lime: '#3df07f', // buy, and prices proven by sales
        tang: '#ffa04a', // maybe
        punch: '#ff76a4', // pass, and errors
        sky: '#74d6ff', // working right now
      },
      fontFamily: {
        sans: ['"Funnel Sans Variable"', 'system-ui', 'sans-serif'],
        display: ['"Funnel Display Variable"', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        sweep: { '0%,100%': { top: '2%' }, '50%': { top: '96%' } },
        flood: {
          from: { clipPath: 'circle(8% at 22% 34%)' },
          to: { clipPath: 'circle(150% at 22% 34%)' },
        },
        drop: { from: { transform: 'translateY(-120%)' }, to: { transform: 'none' } },
        stick: {
          from: { transform: 'scale(1.35) rotate(-8deg)', opacity: '0' },
          to: { transform: 'none', opacity: '1' },
        },
        blink: { from: { opacity: '0.85' }, to: { opacity: '0' } },
      },
      animation: {
        sweep: 'sweep 2.2s ease-in-out infinite',
        flood: 'flood 620ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        drop: 'drop 420ms cubic-bezier(0.2, 0.9, 0.3, 1.1)',
        stick: 'stick 260ms cubic-bezier(0.2, 0.9, 0.3, 1.2)',
        blink: 'blink 260ms ease-out forwards',
      },
    },
  },
  plugins: [],
};

export default config;
