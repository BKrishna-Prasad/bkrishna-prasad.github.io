export const site = {
  name: 'Krishna Prasad Bhavaraju',
  descriptor: 'Computational neuroscience & learning',
  description: 'Krishna Prasad Bhavaraju’s portfolio on computational neuroscience, learning algorithms and neural data.',
  navigation: [
    { id: 'about', label: 'About', href: '/about/' },
    { id: 'work', label: 'Selected Work', href: '/work/' },
    { id: 'personal', label: 'Beyond Work', href: '/personal/' },
  ],
  profiles: [
    { label: 'GitHub', icon: 'github', href: 'https://github.com/BKrishna-Prasad' },
    { label: 'Google Scholar', icon: 'graduation-cap', href: 'https://scholar.google.com/citations?user=srRvb_IAAAAJ&hl=en' },
    { label: 'LinkedIn', icon: 'linkedin', href: 'https://www.linkedin.com/in/krishna-prasad-bhavaraju-94815329a/' },
  ],
  landscape: {
    title: 'An energy landscape',
    instruction: 'Click the illustrative surface to drop the ball. Drag to turn the terrain.',
    fallbackAlt: 'A sculpted terrain cutaway with ridges and three attractor basins.',
  },
  about: {
    illustration: {
      src: '/images/about/hiranyagarbha.jpg',
      width: 1024,
      height: 741,
      alt: 'A golden egg against a dark blue field of flowing, concentric lines.',
      title: 'Hiranyagarbha — The Golden Cosmic Egg',
      caption: 'Manaku of Guler, c. 1740. A representation of the primordial source of creation in Hindu cosmology.',
      credit: 'Bharat Kala Bhavan, Varanasi · Public-domain artwork and reproduction',
      source: 'https://commons.wikimedia.org/wiki/File:Golden_cosmic_egg_Hiranyagarbha_by_Manaku.jpg',
    },
  },
  performance: {
    title: 'South Asian Music Ensemble',
    credit: 'Sonia Sabri Company',
    description: "A musical performance I was part of with the University of Birmingham's South Asian Music Ensemble at AKAAR 2025.",
    url: 'https://youtu.be/glOgEBdvgSU',
    thumbnail: {
      url: 'https://i.ytimg.com/vi/glOgEBdvgSU/hqdefault.jpg',
      width: 480,
      height: 360,
    },
  },
} as const;

export type SitePath = '/' | (typeof site.navigation)[number]['href'];
