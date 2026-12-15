export function usdLabel(amount,rate){
  if (!(Number(rate)>0)) return 'USD · Cotización pendiente de Administración'
  const tc=Number(rate).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:4})
  const cents=Math.round(Number(amount)*100)
  if(!Number.isSafeInteger(cents)||cents<=0)return '1 USD = $ '+tc
  const n=BigInt(cents)*10000n, d=BigInt(Math.round(Number(rate)*10000))
  const usd=(2n*n+d)/(2n*d)
  return 'USD '+(usd/100n).toLocaleString('es-AR')+','+String(usd%100n).padStart(2,'0')+' · 1 USD = $ '+tc
}
export function parseRate(raw){
 const s=String(raw).trim()
 if (/^[1-9][0-9]{0,2}([.][0-9]{3})+$/.test(s)) return Number(s.replaceAll('.',''))
 const a=s.includes(',')&&/^([0-9]{1,3}([.][0-9]{3})+|[0-9]+),[0-9]{1,4}$/.test(s)?s.replaceAll('.','').replace(',','.'):s
 return /^[0-9]{1,12}([.][0-9]{1,4})?$/.test(a)&&Number(a)>0?Number(a):null
}
