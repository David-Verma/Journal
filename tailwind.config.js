/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        record: {
          blue: '#4F83F1',
          green: '#24C99A',
          red: '#F16B79',
          amber: '#F3BB58',
          purple: '#A78BFA'
        }
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        heading: ['Manrope', 'Inter', 'sans-serif']
      }
    }
  },
  plugins: []
};
