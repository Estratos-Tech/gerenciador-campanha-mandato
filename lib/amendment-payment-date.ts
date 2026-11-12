export function formatPaymentDate(iso:string|null|undefined):string {
  return iso&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.split('-').reverse().join('/'):'Não informada pela fonte';
}
