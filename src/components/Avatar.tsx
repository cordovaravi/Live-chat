/* eslint-disable @next/next/no-img-element */
export function Avatar({ src, name, size = 36 }: { src?: string | null; name: string; size?: number }) {
  const initials = name.trim().slice(0, 1).toUpperCase() || "?";
  if (src)
    return <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, background: `hsl(${hue} 55% 40%)`, fontSize: size * 0.42 }}
    >
      {initials}
    </span>
  );
}
