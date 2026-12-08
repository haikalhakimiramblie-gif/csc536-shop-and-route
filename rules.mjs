export const nodes={S:[-5,3],A:[-4,-3],B:[0,2],C:[4,-3],H:[6,3]};
export const edges=[['S','A',3,true],['S','B',4],['A','B',2],['A','C',2],['B','C',3,true],['B','H',7],['C','H',2]].map(([a,b,km,oneWay=false])=>({a,b,km,oneWay}));
export function step(a,b){return edges.find(e=>e.a===a&&e.b===b||!e.oneWay&&e.b===a&&e.a===b)?.km??null}
export function distance(path){return path.slice(1).reduce((n,b,i)=>n+(step(path[i],b)??Infinity),0)}
export function best(){let answer={path:[],km:Infinity};function visit(p){const km=distance(p),a=p.at(-1);if(km>=answer.km)return;if(a==='H'){answer={path:p,km};return}for(const b of Object.keys(nodes))if(!p.includes(b)&&step(a,b)!==null)visit([...p,b])}visit(['S']);return answer}
export function tree(ids){const unique=new Set(ids);if(ids.length!==4||unique.size!==4||ids.some(i=>!edges[i]))return false;const seen=new Set(['S']);for(let k=0;k<4;k++)for(const i of ids){const {a,b}=edges[i];if(seen.has(a)||seen.has(b)){seen.add(a);seen.add(b)}}return seen.size===5}
export const orders=[{product:'apple',qty:4,unit:7,buy:3},{product:'orange',qty:5,unit:6,buy:2},{product:'banana',qty:6,unit:5,buy:2}];
export function ledger(day,km){const {qty,unit,buy}=orders[(day-1)%3],sales=qty*unit,cost=qty*buy,stockPaid=(qty+2)*buy,inventory=stockPaid-cost,passive=12,fixed=6,rate=day%3===2?1.5:1,fuel=km*rate,cash=sales+passive-stockPaid-fixed-fuel,profit=sales+passive-cost-fixed-fuel,reserve=Math.ceil((sales+passive)*10)/100,available=Math.round((cash-reserve)*100)/100;return {sales,cost,stockPaid,inventory,passive,fixed,rate,fuel,cash,profit,reserve,available}}
export const mastered=points=>points>=3;
export const catalog={apple:{unit:7,buy:3},orange:{unit:6,buy:2},banana:{unit:5,buy:2},mango:{unit:8,buy:3},watermelon:{unit:9,buy:4}};
export const comboOrders=[
  [{product:'apple',qty:3},{product:'banana',qty:2},{product:'orange',qty:1}],
  [{product:'apple',qty:2},{product:'banana',qty:2},{product:'mango',qty:2}],
  [{product:'apple',qty:2},{product:'banana',qty:3},{product:'watermelon',qty:1}]
];
export function comboOrder(day=1){return comboOrders[(Math.max(1,day)-1)%comboOrders.length].map(x=>({...x,...catalog[x.product]}))}
export function comboLedger(items,km,rate=1){
  const lines=items.map(x=>({...x,unit:x.unit??catalog[x.product].unit,buy:x.buy??catalog[x.product].buy,stocked:x.stocked??(x.qty+1)}));
  const sales=lines.reduce((n,x)=>n+x.qty*x.unit,0);
  const cost=lines.reduce((n,x)=>n+x.qty*x.buy,0);
  const stockPaid=lines.reduce((n,x)=>n+x.stocked*x.buy,0);
  const inventory=stockPaid-cost,passive=12,fixed=6,fuel=km*rate;
  const cash=sales+passive-stockPaid-fixed-fuel,profit=sales+passive-cost-fixed-fuel;
  const reserve=Math.ceil((sales+passive)*10)/100,available=Math.round((cash-reserve)*100)/100;
  return {sales,cost,stockPaid,inventory,passive,fixed,rate,fuel,cash,profit,reserve,available};
}


