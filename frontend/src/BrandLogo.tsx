type BrandLogoProps = {
  compact?: boolean;
  className: string;
};

export default function BrandLogo({ compact = false, className }: BrandLogoProps) {
  return (
    <img
      src={compact ? "/earis_mini.png" : "/earis.png"}
      alt="EARIS"
      className={`max-h-12 max-w-24 object-contain ${className}`}
    />
  );
}
