type JourneyLogo = {
  src: string;
  width: number;
  height: number;
};

const logo = (file: string, width: number, height: number): JourneyLogo => ({
  src: `/images/about/journey/${file}.png`,
  width,
  height,
});

export const journeyLogos: Readonly<Partial<Record<string, JourneyLogo>>> = {
  ece: logo('srkr-engineering-college', 446, 480),
  wipro: logo('wipro', 501, 399),
  msc: logo('university-of-birmingham', 640, 483),
  amico: logo('amico-lab', 360, 340),
  vr: logo('virtual-reality-lab', 70, 70),
  mind: logo('iit-delhi', 148, 148),
  nma: logo('neuromatch-academy', 280, 280),
  epilepsy: logo('iiit-delhi', 259, 148),
};
