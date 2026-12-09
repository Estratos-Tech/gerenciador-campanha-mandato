export function monthBounds(month:string):{start:string;end:string}|null {
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return null;
 const [year,m]=month.split('-').map(Number);if(year<1900||year>9999)return null;
 return {start:`${month}-01`,end:`${month}-${new Date(Date.UTC(year,m,0)).getUTCDate()}`};
}
export function validDate(date:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;const t=new Date(date+'T12:00:00Z');return !Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===date;}
export function validOptionalDateRange(start:string,end:string){return (!start||validDate(start))&&(!end||validDate(end))&&(!start||!end||start<=end);}
export function dateInPeriod(date:string|undefined,start:string,end:string){return !!date&&validDate(date)&&validDate(start)&&validDate(end)&&start<=end&&date>=start&&date<=end;}
