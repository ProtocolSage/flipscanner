import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        velvet: '#0e1430', // ground: the lining of a display case
        case: '#182044', // raised surfaces
        seam: '#33407a', // borders and dividers
        paper: '#eef1fb', // main text
        mist: '#aab4da', // secondary text
        foil: '#f6bb42', // brand gold, prices, main action
        mint: '#6fe3a5', // buy, proven prices
        coral: '#ff9488', // pass, errors
        signal: '#5fe9dc', // live scanning and focus only
      },
      fontFamily: {
        sans: ['"Sofia Sans Variable"', 'system-ui', 'sans-serif'],
        tag: ['"Sofia Sans Extra Condensed Variable"', '"Arial Narrow"', 'sans-serif'],
      },
      keyframes: {
        sweep: { '0%,100%': { top: '6%' }, '50%': { top: '92%' } },
        swing: {
          '0%': { transform: 'rotate(0)' },
          '25%': { transform: 'rotate(-1.6deg)' },
          '55%': { transform: 'rotate(1deg)' },
          '80%': { transform: 'rotate(-0.4deg)' },
          '100%': { transform: 'rotate(0)' },
        },
      },
      animation: {
        sweep: 'sweep 2.4s ease-in-out infinite',
        swing: 'swing 700ms ease-out',
      },
    },
  },
  plugins: [],
};

export default config;
