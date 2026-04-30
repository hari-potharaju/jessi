/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        pink: {
          25:  '#fff5f9',
          50:  '#fdf2f8',
          100: '#fce7f3',
          200: '#fbcfe8',
          300: '#f9a8d4',
          400: '#f472b6',
          500: '#ec4899',
          600: '#db2777',
        },
      },
      boxShadow: {
        card: '0 1px 8px 0 rgba(236,72,153,0.07), 0 1px 3px 0 rgba(0,0,0,0.04)',
      },
    },
  },
  plugins: [],
}
