/** Dedicated workers have separate V8 isolates; do not present the page heap as their total. */
export async function workerMemory(browser) {
  const session=await browser.newBrowserCDPSession(), rows=[];
  try {
    const {targetInfos}=await session.send('Target.getTargets');
    for(const target of targetInfos.filter(t=>t.type==='worker')) {
      const {sessionId}=await session.send('Target.attachToTarget',{targetId:target.targetId,flatten:false});
      try {
        async function command(id,method) {
          let listener, timer;
          const response=new Promise((resolve,reject)=>{
            timer=setTimeout(()=>reject(new Error('Worker memory response timed out')),5000);
            listener=event=>{
              if(event.sessionId!==sessionId)return;
              const message=JSON.parse(event.message);
              if(message.id===id) message.error?reject(new Error(JSON.stringify(message.error))):resolve(message.result);
            };
            session.on('Target.receivedMessageFromTarget',listener);
          });
          try {await session.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id,method})});return await response;}
          finally {clearTimeout(timer);session.off('Target.receivedMessageFromTarget',listener);}
        }
        await command(1,'HeapProfiler.collectGarbage');
        rows.push({target:target.targetId,...await command(2,'Runtime.getHeapUsage')});
      } catch (error) { rows.push({target:target.targetId, unavailable:String(error)}); } finally {await session.send('Target.detachFromTarget',{sessionId}).catch(()=>{});}
    }
  } finally {await session.detach();}
  return rows;
}
