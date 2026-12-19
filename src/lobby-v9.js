import frost from './lobby-scenes/frost.webp?inline';
import docks from './lobby-scenes/docks.webp?inline';
import mines from './lobby-scenes/mines.webp?inline';
export const mapArt=Object.freeze({frost,docks,mines});

export function routePoster(region){
 const {w,h,palette:{floorA,floorB,accent},paths,walls,zones}=region;
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'"><defs><linearGradient id="f" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="'+floorA+'"/><stop offset="1" stop-color="'+floorB+'"/></linearGradient><pattern id="g" width="140" height="140" patternUnits="userSpaceOnUse"><path d="M140 0H0v140" fill="none" stroke="'+accent+'" stroke-opacity=".19" stroke-width="5"/></pattern></defs><rect width="100%" height="100%" fill="url(#f)"/><rect width="100%" height="100%" fill="url(#g)"/>'+
 walls.map(b=>'<rect x="'+b.x+'" y="'+b.y+'" width="'+b.w+'" height="'+b.h+'" fill="'+accent+'" opacity=".29"/>').join('')+
 paths.map(p=>'<polyline points="'+p.map(a=>a.join(',')).join(' ')+'" fill="none" stroke="'+accent+'" stroke-width="32" stroke-opacity=".65" stroke-dasharray="50 34"/>').join('')+
 zones.map(p=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="'+(p.id==='arena'?67:36)+'" fill="'+accent+'"/>').join('')+'</svg>';
 return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
