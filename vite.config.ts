import { defineConfig } from 'vite'

// WhatsApp, Facebook and others only show the share image if its address is complete.
// Vercel tells us the address of the live site while it builds. To use another one, set
// SITE_URL (for example https://invitation.example.com) in the project's settings.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL
const site = (process.env.SITE_URL ?? (host ? `https://${host}` : '')).replace(/\/+$/, '')

export default defineConfig({
  plugins: [
    {
      name: 'share-image-address',
      transformIndexHtml: (html) => html.replaceAll('%SITE%', site),
    },
  ],
})
