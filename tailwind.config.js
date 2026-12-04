/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/context/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/modules/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: 'rgb(var(--brand-50) / <alpha-value>)',
          100: 'rgb(var(--brand-100) / <alpha-value>)',
          200: 'rgb(var(--brand-200) / <alpha-value>)',
          300: 'rgb(var(--brand-300) / <alpha-value>)',
          400: 'rgb(var(--brand-400) / <alpha-value>)',
          500: 'rgb(var(--brand-500) / <alpha-value>)',
          600: 'rgb(var(--brand-600) / <alpha-value>)',
          700: 'rgb(var(--brand-700) / <alpha-value>)',
          800: 'rgb(var(--brand-800) / <alpha-value>)',
          900: 'rgb(var(--brand-900) / <alpha-value>)',
          950: 'rgb(var(--brand-950) / <alpha-value>)',
        },
        pistachio: {
          50: 'rgb(var(--pistachio-50) / <alpha-value>)',
          100: 'rgb(var(--pistachio-100) / <alpha-value>)',
          500: 'rgb(var(--pistachio-500) / <alpha-value>)',
          600: 'rgb(var(--pistachio-600) / <alpha-value>)',
          700: 'rgb(var(--pistachio-700) / <alpha-value>)',
        },
        gold: {
          400: 'rgb(var(--gold-400) / <alpha-value>)',
          500: 'rgb(var(--gold-500) / <alpha-value>)',
          600: 'rgb(var(--gold-600) / <alpha-value>)',
        },
        hafsa: {
          ivory: '#FAF6F0',      // Warm Calacatta Ivory (Primary Canvas)
          cream: '#F3ECE1',      // Soft Almond Cream (Secondary Surface)
          surface: '#FFFDF9',    // Warm Elevated Card Surface
          border: '#E6DDD0',     // Subtle Marble Border
          espresso: '#231710',   // Deep Espresso Roast (Primary Ink & Dark Surface)
          walnut: '#5C493C',     // Warm Walnut (Secondary Readable Ink)
          muted: '#7A6859',      // Muted Warm Taupe (Captions)
          oak: '#C88A4B',        // Warm Honey Oak (Structural Warm Accent)
          gold: '#D4AF37',       // Royal Champagne Gold (Primary Conversion CTA — ALWAYS #231710 text)
          'gold-hover': '#C39A24',
          'gold-soft': '#FBF3E4',
          pistachio: '#2F5D46',  // Refined Pistachio Green (Trust / Fresh / Success)
          cherry: '#A8382B',     // Roasted Coffee Cherry (Discount / Urgency)
        },
      },
      fontFamily: {
        cairo: ['var(--font-cairo)', 'Cairo', 'Segoe UI', 'Tahoma', 'sans-serif'],
        tajawal: ['var(--font-tajawal)', 'Tajawal', 'var(--font-cairo)', 'Segoe UI', 'Tahoma', 'sans-serif'],
      },
      borderRadius: {
        card: '1.25rem',
        control: '0.75rem',
      },
      boxShadow: {
        card: '0 2px 10px -4px rgba(35, 23, 16, 0.05), 0 8px 24px -12px rgba(35, 23, 16, 0.08)',
        'card-hover': '0 14px 32px -10px rgba(35, 23, 16, 0.13), 0 4px 12px -4px rgba(212, 175, 55, 0.14)',
        elevated: '0 16px 40px -12px rgba(35, 23, 16, 0.18)',
        subtle: '0 1px 3px rgba(35, 23, 16, 0.06)',
      },
    },
  },
  plugins: [],
};
