import {project,turn} from './iso';
import type {World} from './scene';

/** Include roofs as well as ground; tall city buildings must fit after a quarter turn. */
export function fitWorldView(world:World,rot:number,width:number,height:number,zoom=1){
 const tw=rot%2?world.d:world.w,td=rot%2?world.w:world.d;
 const view={rot,tile:1,cx:0,cy:0},points:[number,number][]=[];
 const add=(x:number,y:number,z:number)=>{const [a,b]=turn(x,y,world.w,world.d,rot);points.push(project(a,b,z,tw,td,view));};
 for(const x of [0,world.w])for(const y of [0,world.d])add(x,y,0);
 for(const item of world.items)for(const x of [item.x,item.x+item.w])for(const y of [item.y,item.y+item.d])add(x,y,item.h+1);
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const tile=Math.max(1,Math.min((width-32)/Math.max(1,right-left),(height-48)/Math.max(1,bottom-top)))*zoom;
 return {rot,tile,dy:-(top+bottom)*tile/2};
}
