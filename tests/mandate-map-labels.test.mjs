import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interiorAnchor, layoutMapLabels} from '../lib/mandate-map-labels.ts';
const rect = (x,y,w,h) => [[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
test('nome municipal mantém acentos e palavras completas, com fonte pequena e caixa interna',()=>{
 const name='São José da Tapera';
 const labels=layoutMapLabels([{id:'1',rings:[rect(0,0,140,100)]}],()=>name,[0,0,760,580],'',760);
 assert.equal(labels.length,1);
 assert.equal(labels[0].lines.join(' '),name);
 assert.ok(labels[0].font<=10);
 assert.ok(labels[0].box[0]>=0 && labels[0].box[2]<=140);
});
test('siglas próximas são todas exibidas sem sobreposição',()=>{
 const ids=['RN','PB','PE','AL','SE','DF'];
 const labels=layoutMapLabels(ids.map((id,i)=>({id,rings:[rect(100+i*2,100,3,3)]})),id=>id,[0,0,760,580],'',760,true);
 assert.equal(labels.length,ids.length);
 for(let i=0;i<labels.length;i++) for(let j=0;j<i;j++){
  const a=labels[i].box,b=labels[j].box;
  assert.ok(!(a[0]<b[2] && a[2]>b[0] && a[1]<b[3] && a[3]>b[1]));
 }
});
test('centro do rótulo permanece no polígono e fora do buraco',()=>{
 const point=interiorAnchor([rect(0,0,100,100),rect(30,30,40,40)]);
 assert.ok(!(point[0]>30 && point[0]<70 && point[1]>30 && point[1]<70));
 assert.ok(point[0]>0 && point[0]<100 && point[1]>0 && point[1]<100);
});
test('município pequeno só ganha texto quando o zoom permite ler sem sobrepor',()=>{
 const shapes=[{id:'1',rings:[rect(20,20,20,20)]}];
 const name='São José da Tapera';
 assert.equal(layoutMapLabels(shapes,()=>name,[0,0,760,580],'',760).length,0);
 const zoom=layoutMapLabels(shapes,()=>name,[15,15,30,30],'1',760);
 assert.equal(zoom.length,1);
 assert.equal(zoom[0].lines.join(' '),name);
});
