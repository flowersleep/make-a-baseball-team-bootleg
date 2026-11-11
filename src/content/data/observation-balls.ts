/** Exact EV (tenths of km/h, 12 bits) and launch angle (degrees +90, 8 bits).
 * Four base64 characters per point; concatenation needs no per-game headers or separators. */
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const lookup=new Int16Array(128).fill(-1);for(let i=0;i<alphabet.length;i++)lookup[alphabet.charCodeAt(i)]=i;
export function packBallPairs(rows:readonly number[][]):string {
 let out='';for(const r of rows){const ev=r[0]!,angle=r[1]!+90;
  if(!Number.isInteger(ev)||ev<0||ev>4095||!Number.isInteger(angle)||angle<0||angle>255)throw Error('Invalid observed batted ball');
  const n=ev*256+angle;out+=alphabet[n>>>18]!+alphabet[(n>>>12)&63]!+alphabet[(n>>>6)&63]!+alphabet[n&63]!;
 }return out;
}
export function readBallPairs(text:string):number[][] {
 if(text.length%4||text.length>200000)throw Error('Invalid observed ball length');const rows:number[][]=[];
 for(let i=0;i<text.length;i+=4){const a=lookup[text.charCodeAt(i)]??-1,b=lookup[text.charCodeAt(i+1)]??-1,c=lookup[text.charCodeAt(i+2)]??-1,d=lookup[text.charCodeAt(i+3)]??-1;
  if(a<0||a>3||b<0||c<0||d<0)throw Error('Invalid observed ball encoding');const n=(a<<18)|(b<<12)|(c<<6)|d;rows.push([n>>>8,(n&255)-90]);
 }return rows;
}
