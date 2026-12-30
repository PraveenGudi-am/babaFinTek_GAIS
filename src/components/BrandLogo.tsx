export const BRAND_LOGO_FULL_DARK = '/assets/aistudio/babafintek-full-dark_182cf7d0.png';
export const BRAND_LOGO_FULL_LIGHT = '/assets/aistudio/babafintek-full-light_323df235.png';
export const BRAND_LOGO_HEADER_LIGHT = '/assets/aistudio/babafintek-header-light_603ceeed.png';
export const BRAND_ICON_DARK = '/assets/aistudio/babafintek-icon-dark_2de1543d.png';
export const BRAND_ICON_LIGHT = '/assets/aistudio/babafintek-icon-light_19773f01.png';

type BrandLogoProps = {
  variant?: 'header' | 'full' | 'full-dark' | 'icon';
  className?: string;
  alt?: string;
};

export function BrandLogo({
  variant = 'full',
  className = '',
  alt = 'BabaFintek Research',
}: BrandLogoProps) {
  if (variant === 'full-dark') {
    const sizeClass = className || 'h-20';
    return (
      <img
        src={BRAND_LOGO_FULL_DARK}
        alt={alt}
        className={`block w-auto object-contain shrink-0 ${sizeClass}`}
      />
    );
  }

  if (variant === 'icon') {
    const sizeClass = className || 'h-8 w-8';
    return (
      <>
        <img
          src={BRAND_ICON_LIGHT}
          alt={alt}
          className={`block dark:hidden object-contain shrink-0 ${sizeClass}`}
        />
        <img
          src={BRAND_ICON_DARK}
          alt={alt}
          className={`hidden dark:block object-contain rounded-lg shrink-0 ${sizeClass}`}
        />
      </>
    );
  }

  if (variant === 'header') {
    return (
      <>
        {/* Light mode: crisp transparent header logo without tagline */}
        <img
          src={BRAND_LOGO_HEADER_LIGHT}
          alt={alt}
          className={`block dark:hidden w-auto object-contain shrink-0 ${className || 'h-9 sm:h-10'}`}
        />
        {/* Dark mode: crisp icon mark + legible wordmark (avoids shrinking the tagline banner) */}
        <span className="hidden dark:flex items-center gap-2.5 shrink-0 whitespace-nowrap">
          <img
            src={BRAND_ICON_DARK}
            alt=""
            aria-hidden="true"
            className="h-8 w-8 sm:h-9 sm:w-9 object-contain rounded-lg ring-1 ring-white/10 shrink-0"
          />
          <span className="font-sans text-[1.15rem] sm:text-[1.25rem] font-bold tracking-tight leading-none">
            <span className="text-white">Baba</span>
            <span className="text-[#20C997]">Fintek</span>
          </span>
        </span>
      </>
    );
  }

  const sizeClass = className || 'h-16 sm:h-[72px]';
  return (
    <>
      <img
        src={BRAND_LOGO_FULL_LIGHT}
        alt={alt}
        className={`block dark:hidden w-auto object-contain shrink-0 ${sizeClass}`}
      />
      <img
        src={BRAND_LOGO_FULL_DARK}
        alt={alt}
        className={`hidden dark:block w-auto object-contain rounded-xl ring-1 ring-white/10 shrink-0 ${sizeClass}`}
      />
    </>
  );
}
