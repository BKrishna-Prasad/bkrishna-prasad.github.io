export const site = {
  name: 'Krishna Prasad Bhavaraju',
  descriptor: 'Computational neuroscience & learning',
  snowlineTagline: 'A landscape of memories',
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
  about: {
    illustration: {
      src: '/images/about/hiranyagarbha.jpg',
      width: 1024,
      height: 741,
      alt: 'A golden egg against a dark blue field of flowing, concentric lines.',
      title: 'Hiranyagarbha — The Golden Cosmic Egg',
      caption: 'Manaku of Guler, c. 1740 · Bharat Kala Bhavan, Varanasi',
      description: 'An ancient Indian contemplation of the origins of existence, reflecting a curiosity that transcends time and disciplines.',
      source: 'https://commons.wikimedia.org/wiki/File:Golden_cosmic_egg_Hiranyagarbha_by_Manaku.jpg',
    },
  },
  performance: {
    title: 'South Asian Music Ensemble',
    context: 'University of Birmingham · AKAAR 2025',
    credit: 'Sonia Sabri Company',
    description: 'A musical performance with the University of Birmingham’s South Asian Music Ensemble.',
    videoId: 'glOgEBdvgSU',
    url: 'https://www.youtube.com/watch?v=glOgEBdvgSU',
    thumbnail: {
      url: '/images/personal/south-asian-music-ensemble.jpg',
      width: 480,
      height: 360,
    },
  },
} as const;

export type SitePath = '/' | (typeof site.navigation)[number]['href'];
