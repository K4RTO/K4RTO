export const flights = ["mist","alpine","coast","aurora"] as const;
export type Flight = typeof flights[number];

export const WALLPAPER_PRESETS = [
  ...flights.map(id => ({id, labelKey:"wallpaper."+id, swatch:`url(/System/${id}.webp) center / cover`})),
  { id:"monterey-dark", labelKey:"wallpaper.montereyDark", swatch:"linear-gradient(140deg,#080d3b,#4a2597 49%,#80dfff 50%,#433fab 55%,#100c44)" },
  { id:"silver", labelKey:"wallpaper.silver", swatch:"linear-gradient(155deg,#eeeae8,#f6f7fa 47%,#b3cee8 48%,#738eac 75%,#ddefff)" },
  { id:"bloom", labelKey:"wallpaper.bloom", swatch:"radial-gradient(ellipse at 85% 65%,#51467e,#1e2747 45%,#080c18 80%)" },
  { id:"solar", labelKey:"wallpaper.solar", swatch:"linear-gradient(35deg,#b37571,#efbf9d 40%,#ffeed6 65%,#dec4ba)" },
];

export function wallpaperId(value: unknown) {
  return WALLPAPER_PRESETS.find(p=>p.id===value)?.id ?? "mist";
}

export function isFlight(value: string): value is Flight {
  return flights.some(id=>id===value);
}
