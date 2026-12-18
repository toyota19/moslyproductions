import React from 'react';

interface PageBackdropProps {
  imageSrc: string;
  alt: string;
}

export const PageBackdrop: React.FC<PageBackdropProps> = ({ imageSrc, alt }) => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none bg-[#09090B]"
    >
      <img
        src={imageSrc}
        alt={alt}
        className="h-full w-full object-cover object-center opacity-50 scale-[1.03]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#09090B]/70 via-[#09090B]/45 to-[#09090B]/85" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.12),transparent_65%)]" />
    </div>
  );
};
