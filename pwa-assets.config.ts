import { defineConfig } from '@vite-pwa/assets-generator/config'

// The app icons of Folio, made from public/icons/folio.svg by `npm run icons`, next to it: folio-192.png and so on.
// The maskable and Apple icons fill their square with the tile's own colour, so a mask of any shape cuts no corner.
// Copy folio.svg, folio-apple-180.png and folio-192.png to public/icon.svg, apple-touch-icon.png and logo.png after.
const background = '#6940a5'

export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    transparent: { sizes: [192, 512], padding: 0 },
    maskable: { sizes: [512], padding: 0.1, resizeOptions: { background } },
    apple: { sizes: [180], padding: 0, resizeOptions: { background } },
    assetName: (type, size) => `folio-${type === 'transparent' ? '' : `${type}-`}${size.width}.png`,
  },
  images: ['public/icons/folio.svg'],
})
