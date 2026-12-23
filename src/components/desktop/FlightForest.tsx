"use client";

// Eight evergreen silhouettes, generated once on the first flight.
// Red marks bark, green carries needle light, blue stores snow exposure.
let atlas: HTMLCanvasElement | undefined;
export function forestAtlas() {
  if (atlas) return atlas;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let state = 83;
  const random = () => (state = (Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
  ctx.lineCap = "round";
  for (let n=0; n<8; n++) {
    const center = n*128+64;
    const pine = n>=3 && n<6, fir=n>=6;
    const base = (pine ? 125 : 182)+random()*36;
    const width = (pine ? 45 : fir ? 40 : 34)+random()*10;
    ctx.save();
    ctx.beginPath();
    ctx.rect(center-61,2,122,254);
    ctx.clip();
    ctx.fillStyle = "#ff2300";
    ctx.beginPath();
    ctx.moveTo(center-3,256);
    ctx.lineTo(center+.5,6);
    ctx.lineTo(center+3,256);
    ctx.fill();
    for (let y=base; y>5; y-=(pine ? 4 : 2)+random()*4) {
      for (const sign of [-1,1]) {
        const length = sign*(3+width*Math.pow(y/base,pine ? .36 : fir ? .72 : .96))*(.43+.62*random());
        const drop = Math.abs(length)*((pine ? -.28 : fir ? .47 : .12)+.37*random());
        const start = y+random()*6;
        const light=Math.round(38+random()*67+sign*19+(1-y/base)*52);
        const snow=Math.round(255*Math.min(1,.12+.54*(1-y/base)+.4*Math.abs(length)/width));
        ctx.strokeStyle = `rgb(0,${light},${snow})`;
        ctx.lineWidth = 1.55+random()*2+.35*(1-y/base);
        ctx.beginPath();
        ctx.moveTo(center,start);
        ctx.lineTo(center+length,start+drop);
        for (let i=0; i<16; i++) {
          const u = random(), x = center+u*length, h = start+u*drop;
          ctx.moveTo(x,h);
          ctx.lineTo(x+length*(.05+.18*random()),h+(random()-.32)*(5+drop*.56));
        }
        ctx.stroke();
        // Catch light along the upper edge of the last third of each bough.
        ctx.strokeStyle = `rgb(0,${light+54},${snow})`;
        ctx.lineWidth = .9;
        ctx.beginPath();
        ctx.moveTo(center+length*.64,start+drop*.64-.8);
        ctx.lineTo(center+length,start+drop-.5);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  return atlas = canvas;
}
