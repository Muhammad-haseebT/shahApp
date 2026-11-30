/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#167A4A',
        deep: '#105C39',
        soft: '#E8F4EC',
        mint: '#BFE5CC',
        'app-bg': '#F7F9F7',
        surface: '#FFFFFF',
        ink: '#17231C',
        muted: '#68756D',
        'border-subtle': '#E3EAE5',
        success: '#218653',
        'success-bg': '#E4F5EA',
        warning: '#D99120',
        'warning-bg': '#FFF4DF',
        danger: '#C94343',
        'danger-bg': '#FDECEC',
        info: '#3478B8',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        fab: '0 4px 12px rgba(16, 92, 57, 0.35)',
        card: '0 1px 3px rgba(23, 35, 28, 0.04)',
      },
    },
  },
  plugins: [],
};
