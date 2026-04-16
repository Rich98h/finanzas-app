/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ios: {
          blue:   '#007AFF',
          green:  '#34C759',
          red:    '#FF3B30',
          orange: '#FF9500',
          purple: '#AF52DE',
          gray:   '#8E8E93',
          gray2:  '#AEAEB2',
          gray3:  '#C7C7CC',
          gray4:  '#D1D1D6',
          gray5:  '#E5E5EA',
          gray6:  '#F2F2F7',
        },
        surface: {
          light:     '#F2F2F7',
          dark:      '#000000',
          card:      '#FFFFFF',
          'card-dark':  '#1C1C1E',
          'card-dark2': '#2C2C2E',
        },
        // Keep primary alias pointing to iOS blue
        primary: {
          DEFAULT: '#007AFF',
          500:     '#007AFF',
          400:     '#409CFF',
          800:     '#0040DD',
          900:     '#002FA7',
          300:     '#69B3FF',
        },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Display"',
          '"SF Pro Text"',
          '"Helvetica Neue"',
          'sans-serif',
        ],
      },
      borderRadius: {
        card:    '16px',
        chip:    '999px',
        sheet:   '20px',
        ios:     '10px',
      },
      boxShadow: {
        card:      '0 2px 8px rgba(0,0,0,0.08)',
        'card-dark': '0 2px 8px rgba(0,0,0,0.35)',
        sheet:     '0 -4px 24px rgba(0,0,0,0.12)',
      },
      fontSize: {
        'large-title': ['34px', { lineHeight: '41px', fontWeight: '700' }],
        'title1':      ['28px', { lineHeight: '34px', fontWeight: '700' }],
        'title2':      ['22px', { lineHeight: '28px', fontWeight: '700' }],
        'title3':      ['20px', { lineHeight: '25px', fontWeight: '600' }],
        'headline':    ['17px', { lineHeight: '22px', fontWeight: '600' }],
        'body':        ['17px', { lineHeight: '22px', fontWeight: '400' }],
        'callout':     ['16px', { lineHeight: '21px', fontWeight: '400' }],
        'subhead':     ['15px', { lineHeight: '20px', fontWeight: '400' }],
        'footnote':    ['13px', { lineHeight: '18px', fontWeight: '400' }],
        'caption1':    ['12px', { lineHeight: '16px', fontWeight: '400' }],
        'caption2':    ['11px', { lineHeight: '13px', fontWeight: '400' }],
      },
      animation: {
        'skeleton':   'skeleton 1.5s ease-in-out infinite',
        'fade-in':    'fadeIn 0.2s ease',
        'slide-up':   'slideUp 0.3s cubic-bezier(0.32,0.72,0,1)',
        'slide-in':   'slideIn 0.3s cubic-bezier(0.32,0.72,0,1)',
      },
      keyframes: {
        skeleton: {
          '0%, 100%': { opacity: '1' },
          '50%':      { opacity: '0.4' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to:   { opacity: '1' },
        },
        slideUp: {
          from: { transform: 'translateY(100%)', opacity: '0' },
          to:   { transform: 'translateY(0)',    opacity: '1' },
        },
        slideIn: {
          from: { transform: 'translateX(40px)', opacity: '0' },
          to:   { transform: 'translateX(0)',    opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
