import { DetailedHTMLProps, ImgHTMLAttributes, useEffect, useRef } from 'react';

interface ImgProps
  extends DetailedHTMLProps<
    ImgHTMLAttributes<HTMLImageElement>,
    HTMLImageElement
  > {
  onLoad?: () => void;
}

/** fixes the situation when img not fires onLoad at SSR */
const ImageWithSSRLoad = ({ onLoad, ...rest }: ImgProps) => {
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!ref.current?.complete || !onLoad) return;
    onLoad();
  }, [ref, onLoad]);

  return <img {...rest} onLoad={onLoad} alt={rest.alt} ref={ref} />;
};

export { ImageWithSSRLoad };
