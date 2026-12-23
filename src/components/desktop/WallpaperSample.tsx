"use client";

import { isFlight, WALLPAPER_PRESETS } from "./wallpapers";

// Each path is rasterized once as a layer. Only its transform changes per frame.
function fold(path: string, colors: string[], axis: string) {
  const stops = colors.map((color,i) => `<stop offset="${i/(colors.length-1)}" stop-color="#${color}"/>`).join("");
  const edge = '<linearGradient id="edge" stop-color="white"><stop stop-color="white" stop-opacity=".08"/><stop offset=".46" stop-color="white" stop-opacity=".62"/><stop offset="1" stop-color="white" stop-opacity=".12"/></linearGradient>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600" preserveAspectRatio="none"><defs><linearGradient id="g" x1="0" y1="0" ${axis}>${stops}</linearGradient>${edge}</defs><path d="${path}" fill="url(#g)" stroke="url(#edge)" stroke-width=".85"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const up = 'x2=".45" y2=".8"';
const across = 'x2="1" y2=".25"';
const down = 'x2=".22" y2="1"';
const ribbons: Record<string,string[]> = {
  silver:[
    fold("M-80 520 C280 130 520 430 1080 -135 V760 H-80Z",["ffffff","e4eef7","8ca4c0","cfdfef","f6fcff"],up),
    fold("M-80 635 C300 80 565 535 1040 -130 C805 325 445 270 277 720 H-80Z",["b7c9dd","ffffff","b6c8de","ecf3ff","ffffff"],across),
    fold("M-60 610 C208 341 641 465 1140 -215 C760 344 833 493 1120 628 V750 H-60Z",["ffffff","f6faff","cbd9ed","89aacc","f2f8ff"],up),
  ],
  bloom:[
    fold("M1130 -120 C910 226 320 4 460 264 C625 490 850 192 1080 553Z",["060a1a","283661","8aa7eb","35487d","101732"],up),
    fold("M1100 -90 C486 98 857 531 -80 502 C378 596 368 307 690 421 S985 199 1100 -90Z",["161126","51416c","977ab6","403157","0e122b"],across),
    fold("M1120 760 C1012 235 650 535 455 224 C692 482 940 8 1120 48Z",["96b3f8","253461","141833","947cc9","362952","090e18"],down),
  ],
  solar:[
    fold("M-90 -100 C193 300 243 40 1140 582 V730 H-90Z",["fff1d8","edb181","ffe8c5","c77c70","ffdfbc"],up),
    fold("M-100 -160 C290 -130 290 610 1100 411 C662 575 160 150 -100 310Z",["c78560","ffe9c0","fff6df","edb58a","d38c77"],across),
    fold("M-90 136 C370 637 670 112 1160 636 V810 H-90Z",["e39771","ffd9ac","ffebc9","d3927b","9e6168"],down),
  ],
};

export function WallpaperSample({id}:{id:string}) {
  const preset=WALLPAPER_PRESETS.find(p=>p.id===id) ?? WALLPAPER_PRESETS[0];
  return <span aria-hidden className="wall-sample" data-sample={id} style={{background:preset.swatch}}>
    {isFlight(id) ? <span className="sample-depth" style={{background:preset.swatch}}/> :
      id==="monterey-dark" ? <span className="tide"><span/></span> :
      ribbons[id]?.map((image,i)=><span className="silk-fold" key={i} style={{backgroundImage:image}}/>)}
  </span>;
}
