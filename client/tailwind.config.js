/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef4fb',
          100: '#d8e6f5',
          200: '#b6d0eb',
          300: '#84b0de',
          400: '#4e89cd',
          500: '#2d68b0',
          600: '#1f4f8e',
          700: '#183d6e',
          800: '#0F294A',
          900: '#0B1F3A',
          950: '#061224',
        },
        brand: {
          sky: '#0EA5E9',
          skyLight: '#38BDF8',
          orange: '#F97316',
          orangeDark: '#EA580C',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        premium: '0 20px 50px -20px rgba(11, 31, 58, 0.16)',
        card: '0 8px 30px -12px rgba(11, 31, 58, 0.10)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.55s ease-out both',
        float: 'float 4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
