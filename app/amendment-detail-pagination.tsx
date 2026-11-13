import {useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {ListPagination} from '@/components/list-pagination';

export function AmendmentDetailList<T>({items,label,render,activeIndex}:{items:readonly T[];label:string;render:(item:T,index:number)=>ReactNode;activeIndex?:number}) {
  const [page,setPage]=useState(1);
  useEffect(()=>{if(activeIndex!==undefined&&activeIndex>=0)setPage(Math.floor(activeIndex/10)+1);},[activeIndex]);
  const current=Math.min(page,Math.max(1,Math.ceil(items.length/10)));
  const start=(current-1)*10;
  return <>{items.slice(start,start+10).map((item,index)=>render(item,start+index))}{items.length>10&&<ListPagination page={current} pageSize={10} total={items.length} label={label} onPageChange={setPage}/>}</>;
}
