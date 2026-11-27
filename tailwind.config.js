/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#271f35', soft: '#4b4060', mute: '#7a6f8c' },
        cream: '#fbf5ea',
        paper: '#f3ead8',
        sand: { DEFAULT: '#e6d6b8', dark: '#cdb791' },
        gold: { DEFAULT: '#f6c445', light: '#ffe58f', dark: '#c98a1c' },
        orchid: { DEFAULT: '#7f5ae0', light: '#ab8ff3', dark: '#55389f' },
        cherry: { DEFAULT: '#e4534f', light: '#f6877a', dark: '#a9343c' },
        moss: { DEFAULT: '#5cb45c', light: '#92d77c', dark: '#3a7d47' },
        stone: { DEFAULT: '#8e8a98', light: '#bfbbc7', dark: '#5e5a69' },
        sky: { DEFAULT: '#a9d0ef', dark: '#4b78d6', deep: '#33529e' },
        coral: { DEFAULT: '#f27b67', dark: '#c4544a' },
      },
      fontFamily: {
        display: ['"Orbia Digits"', '"Pixelify Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        label: ['Silkscreen', '"Pixelify Sans"', 'ui-monospace', 'monospace'],
      },
      keyframes: {
        pop: {
          '0%': { transform: 'scale(0.4) rotate(-6deg)', opacity: '0' },
          '55%': { transform: 'scale(1.15) rotate(2deg)', opacity: '1' },
          '75%': { transform: 'scale(0.95) rotate(-1deg)' },
          '100%': { transform: 'scale(1) rotate(0)', opacity: '1' },
        },
        rise: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        blink: { '0%,100%': { opacity: '1' }, '50%': { opacity: '0.35' } },
        shimmer: { '0%': { backgroundPosition: '-200% 0' }, '100%': { backgroundPosition: '200% 0' } },
        bob: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-3px)' } },
        fadein: { '0%': { opacity: '0', transform: 'translateY(4px)' }, '100%': { opacity: '1', transform: 'none' } },
      },
      animation: {
        pop: 'pop 520ms cubic-bezier(.2,.9,.3,1.2) both',
        rise: 'rise 380ms ease-out both',
        blink: 'blink 1.2s steps(2) infinite',
        shimmer: 'shimmer 3.5s linear infinite',
        bob: 'bob 2.4s ease-in-out infinite',
        fadein: 'fadein 220ms ease-out both',
      },
    },
  },
  plugins: [],
};
