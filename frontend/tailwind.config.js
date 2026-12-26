/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Red Hat Text Variable"', 'system-ui', 'sans-serif'],
        display: ['"Red Hat Display Variable"', 'system-ui', 'sans-serif'],
        mono: ['"Red Hat Mono Variable"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
}

