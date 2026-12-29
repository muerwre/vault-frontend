import type { SwiperOptions } from 'swiper/types';

export const NODE_SWIPER_OPTIONS: SwiperOptions = {
  breakpoints: {
    599: {
      spaceBetween: 20,
    },
  },
  pagination: { type: 'fraction' as const },
} as const;
