import type { Resources } from '../sim/types';

// The stockpile shares the same isometric basis as the building atlas.
function point(x: number, y: number, u: number, v: number, z: number) {
  return { x: x + (u - v) * 32, y: y + (u + v) * 16 - z };
}

function stroke(ctx: CanvasRenderingContext2D, a: {x:number;y:number}, b: {x:number;y:number}) {
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}

/** Subtle weathered grain and nail heads on the empty storage deck. */
export function drawStockpileDeckDetail(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.lineWidth = 0.65;
  for (let n = 0; n < 22; n++) {
    const u = -1.25 + n * 0.116;
    const start = -1.20 + ((n * 37) % 13) * 0.04;
    const end = Math.min(1.22, start + 0.55 + ((n * 17) % 9) * 0.07);
    ctx.strokeStyle = n % 3 === 0 ? 'rgba(222,190,137,0.3)' : 'rgba(52,34,19,0.25)';
    stroke(ctx, point(x,y,u,start,5.2), point(x,y,u,end,5.2));
  }
  ctx.fillStyle = 'rgba(38,28,19,0.65)';
  for (const u of [-1.16, -0.24, 0.24, 1.16]) for (const v of [-1.18, 1.18]) {
    const p = point(x,y,u,v,5.3); ctx.fillRect(p.x,p.y,1,1);
  }
  ctx.restore();
}

/** Fine grain and edge highlights track the actual amount of visible stored goods. */
export function drawStockpileGoodsDetail(ctx: CanvasRenderingContext2D, r: Readonly<Resources>, x: number, y: number): void {
  ctx.save(); ctx.lineWidth = 0.75;
  const wood = Math.min(9, Math.ceil(r.wood / 18));
  for (let i=0; i<wood; i++) {
    const layer = Math.floor(i/3), col = i%3;
    const v = -1.1 + col*0.28 + layer*0.07;
    const z = 10 + layer*5;
    ctx.strokeStyle = 'rgba(226,185,123,0.48)';
    stroke(ctx,point(x,y,-1.09,v+0.06,z),point(x,y,-0.3,v+0.06,z));
    ctx.strokeStyle = 'rgba(63,39,22,0.4)';
    stroke(ctx,point(x,y,-1.04,v+0.15,z),point(x,y,-0.35,v+0.15,z));
  }
  const stone = Math.min(8,Math.ceil(r.stone/12));
  for(let i=0;i<stone;i++) {
    const layer=Math.floor(i/4), slot=i%4, u=0.22+(slot%2)*0.45, v=-1.12+Math.floor(slot/2)*0.45, z=12+layer*7;
    ctx.strokeStyle='rgba(238,232,212,0.5)';
    stroke(ctx,point(x,y,u+0.04,v+0.05,z),point(x,y,u+0.32,v+0.05,z));
    ctx.strokeStyle='rgba(66,61,54,0.28)';
    stroke(ctx,point(x,y,u+0.16,v+0.18,z),point(x,y,u+0.24,v+0.24,z));
  }
  ctx.restore();
}
