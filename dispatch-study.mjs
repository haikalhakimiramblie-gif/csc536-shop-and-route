export const roads=['01','12','24','02','23','34'];
export function mission(seed){const labels=Array.from({length:5},(_,i)=>'ABCDEFGH'[(seed+i)%8]);const w=[2,1+seed%2,2,6+seed%3,2,2+seed%2];return {labels,w,shortKm:w[0]+w[1]+w[2],rate:1.5}}
export function inspect(m,route,closed=false){if(!/^0[0-4]*4$/.test(route)||new Set(route).size!==route.length)return null;let km=0;for(let j=1;j<route.length;j++){const pair=route.slice(j-1,j+1);let i=roads.indexOf(pair);if(i<0){i=roads.indexOf([...pair].reverse().join(''));if([0,1,4].includes(i))return null}if(i<0||closed&&i===2)return null;km+=m.w[i]}return {km}}
function same(a,b){return Array.isArray(a)&&a.length===b.length&&b.every(i=>a.includes(i))}
export function grade(m,k,a){const eq=(v,n)=>v!==''&&v!=null&&Number(v)===n;
 if(k===0)return same(a.ids,[0,1,2,3,4,5]);if(k===1)return same(a.ids,[6,7]);if(k===2)return eq(a.hub,4)&&eq(a.sum,12);if(k===3)return eq(a.inn,1)&&eq(a.out,1);
 if(k===4)return same(a.ids,[0,1,3]);if(k===5){if(!Array.isArray(a.ids)||new Set(a.ids).size!==4||a.ids.length!==4||a.ids.some(i=>!roads[i]))return false;let seen=new Set('0');for(let t=0;t<4;t++)for(const i of a.ids){const [u,v]=roads[i];if(seen.has(u)||seen.has(v)){seen.add(u);seen.add(v)}}return seen.size===5}
 const trip=inspect(m,a.route||'',k===7);if(!trip)return false;const min=k===7?m.w[0]+m.w[1]+m.w[4]+m.w[5]:m.shortKm;return trip.km===min&&eq(a.km,min)&&(k!==7||eq(a.rm,min*m.rate))}
