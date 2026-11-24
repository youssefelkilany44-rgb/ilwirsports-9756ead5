/** Merchant availability is a dated, explicit shipping expectation, not a
 * rolling fallback calculated from a generic fulfillment lead time. */
export function verifiedPreorderDate(value:unknown, now=Date.now()):string|null {
  if(typeof value!=="string")return null;
  const raw=value.trim();
  const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)))?$/.exec(raw);
  if(!m||!Number.isFinite(now))return null;
  const day=Date.parse(m[1]+"-"+m[2]+"-"+m[3]+"T00:00:00Z");
  if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==raw.slice(0,10))return null;
  // Date-only estimates represent a Malaysia calendar day; timestamped dates
  // preserve the merchant's explicit offset. No rolling inferred date.
  const dateOnly=raw.length===10;
  const time=Date.parse(dateOnly?raw+"T00:00:00+08:00":raw);
  const ceiling=new Date(now);ceiling.setUTCFullYear(ceiling.getUTCFullYear()+1);
  const myDay=(ms:number)=>new Date(ms+8*3600000).toISOString().slice(0,10);
  if(!Number.isFinite(time))return null;
  if(dateOnly?(raw<myDay(now)||raw>myDay(ceiling.getTime())):(time<now||time>ceiling.getTime()))return null;
  return raw;
}

/** Display the same shipping expectation as the feed, in Malaysia time.
 * Date-only source values stay on their stated calendar day. */
export function preorderShippingDateLabel(value:unknown,now=Date.now()):string|null {
  const verified=verifiedPreorderDate(value,now);
  if(!verified)return null;
  return new Intl.DateTimeFormat("en-MY",{timeZone:"Asia/Kuala_Lumpur",day:"numeric",month:"long",year:"numeric"}).format(new Date(verified.length===10?verified+"T00:00:00+08:00":verified));
}
