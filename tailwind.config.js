/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        primary: { DEFAULT: '#147B7E', dark: '#0F6366', light: '#E6F2F2' },
        navy: { DEFAULT: '#101D2D', 2: '#182A3D' },
        page: '#F5F7FA',
        ink: { DEFAULT: '#1D2939', muted: '#667085' },
        line: '#E4E7EC',
        success: '#12B76A',
        warning: '#F79009',
        danger: '#F04438',
      },
      boxShadow: { card: '0 1px 2px rgba(16,24,40,0.05)' },
    },
  },
  plugins: [],
};
