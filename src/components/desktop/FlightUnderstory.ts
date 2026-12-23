// Reuse the eight atlas slots and the existing instance tint. Slots 0–2 are
// spruce, 3–5 open pine and 6–7 drooping fir. Keep away from slot boundaries.
export function treeTint(moisture:number,slope:number,y:number,seed:number) {
  const exposure = .36*slope+.03*(y+10);
  const zone = moisture-exposure+.52*(seed-.5);
  const variant = (seed*17)%1;
  const slot = zone<.21 ? 3+Math.floor(3*variant)
    : zone>.63 ? 6+Math.floor(2*variant) : Math.floor(3*variant);
  return .52+.06*(slot+.08+.84*seed);
}

type Vertex = (x:number,y:number,z:number,u:number,v:number,kind:number)=>void;

// A separate seeded stream keeps the original trees and their shadows fixed.
export function understory(x:number,z:number,moisture:number,water:boolean,snow:boolean,
  ground:(x:number,z:number)=>number,vertex:Vertex) {
  let state = Math.imul(x+47,73856093)^Math.imul(z,19349663);
  const rand = () => (state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
  for (let i=0;i<2;i++) {
    if (rand()>.28+.65*moisture) continue;
    const u=x+rand(), v=z+.22+.56*rand(), y=ground(u,v);
    if ((water && y< -9.55) || (snow && (y> -9 || rand()<.52))) continue;
    if (Math.abs(ground(u+.18,v)-y)>.14 || Math.abs(ground(u,v+.18)-y)>.14) continue;
    const pick=rand();
    const kind=pick<.24 ? 6 : moisture>.45 && pick<.65 ? 5 : 4;
    const h=(kind===6 ? .44 : kind===5 ? .30 : .20)*(.68+rand()*.57);
    const angle=rand()*Math.PI;
    for (let j=0;j<2;j++) {
      const a=angle+j*Math.PI/2;
      const dx=h*.81*Math.cos(a), dz=Math.min(.21,h*.7)*Math.sin(a);
      function corner(side:number,top:number) {
        // Signed height lets both triangles fold back to the same root.
        vertex(u+dx*side,y-.055+h*top,v+dz*side,side*h,top,kind);
      }
      corner(-1,0); corner(1,0); corner(-1,1);
      corner(-1,1); corner(1,0); corner(1,1);
    }
  }
}
