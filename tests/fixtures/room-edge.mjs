// Deterministic local approximation of the iuiu HTTP and room socket paths
// the installed SDK actually calls. Playwright never connects this fixture to
// the real edge, and each browser has its own cookies, storage and session.
import assert from 'node:assert/strict';

const projectId='proj_qa_room_fixture';
const publishableKey='pk_qa_room_fixture';
const endpoint='https://11i.xyz';
const roomSocket=/^\/api\/v1\/rooms\/([A-Z0-9]+)\/ws$/;

export function createRoomEdge(origin){
  const sessions=new Map(), slots=new Map(), rooms=new Map(), measurements={
    guests:[], creations:[], sockets:[], runs:[], scores:[], saves:[], blocked:[], faults:[]
  };
  let nextRoom=1,nextPlayer=1;
  function send(ws,msg){ws.send(JSON.stringify(msg));}
  function snapshot(room){return {type:'snapshot',players:[...room.players.values()],hostPlayerId:room.hostPlayerId,roomState:room.state};}
  function broadcast(room,msg,{omit,target}={}){
    for(const [id,ws] of room.sockets)if(id!==omit&&(!target||id===target))send(ws,msg);
  }
  function memberOut(room,id,ws){
    if(room.sockets.get(id)!==ws)return; // Already removed for a simulated link interruption.
    room.sockets.delete(id);
    room.players.delete(id);
    broadcast(room,{type:'player_left',playerId:id});
    if(id!==room.hostPlayerId)return;
    room.hostPlayerId=room.sockets.keys().next().value??null;
    for(const p of room.players.values())p.isHost=p.playerId===room.hostPlayerId;
    broadcast(room,{type:'host_changed',hostPlayerId:room.hostPlayerId});
  }
  async function http(route){
    const req=route.request(), url=new URL(req.url());
    if(url.origin===origin)return route.continue();
    if(url.origin!==endpoint){measurements.blocked.push(req.method()+' '+url.origin);return route.abort('blockedbyclient');}
    const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'content-type,authorization,x-iuiu-project,x-iuiu-key','access-control-allow-methods':'GET,POST,PUT,OPTIONS'};
    const reply=(status,json)=>route.fulfill({status,headers,json});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    const p=url.pathname, m=req.method(), h=req.headers();
    if(h['x-iuiu-project']!==projectId||h['x-iuiu-key']!==publishableKey){
      measurements.faults.push('Non-fixture project credentials in intercepted HTTP');
      return reply(403,{error:'fixture key required'});
    }
    if(m==='POST'&&p==='/api/v1/auth/guest'){
      const id='qa-human-'+nextPlayer++, token='test-only-token-'+id;
      const player={id,projectId,displayName:req.postDataJSON().displayName||'旅人',isGuest:true};
      sessions.set(token,player);measurements.guests.push(player);
      return reply(200,{player,token,expiresAt:Date.now()+3600_000});
    }
    const player=sessions.get((h.authorization||'').replace(/^Bearer /,''));
    if(!player)return reply(401,{error:'unknown local fixture identity'});
    if(m==='POST'&&p==='/api/v1/rooms'){
      const options=req.postDataJSON(),code='QA'+String(nextRoom++).padStart(4,'0');
      rooms.set(code,{code,options,hostPlayerId:player.id,players:new Map(),sockets:new Map(),state:options.initialState});
      measurements.creations.push({code,options});
      return reply(200,{room:{roomCode:code}});
    }
    if(/^\/api\/v1\/storage\/[^/]+$/.test(p)){
      const k=player.id+':'+p,slot=slots.get(k)||{data:null,version:0};
      if(m==='GET')return reply(200,slot);
      if(m==='PUT'){
        const body=req.postDataJSON();
        if(body.expectedVersion!==slot.version)return reply(409,{error:'fixture profile conflict'});
        const saved={data:body.data,version:slot.version+1};slots.set(k,saved);measurements.saves.push({player:player.id,...saved});
        return reply(200,saved);
      }
    }
    if(m==='POST'&&/^\/api\/v1\/leaderboards\/[^/]+\/runs$/.test(p)){
      const now=Date.now(),token='test-only-run-'+measurements.runs.length;
      measurements.runs.push({player:player.id,path:p,token});
      return reply(200,{token,startedAt:now,expiresAt:now+3600_000});
    }
    if(m==='POST'&&/^\/api\/v1\/leaderboards\/[^/]+\/scores$/.test(p)){
      const body=req.postDataJSON();
      const run=measurements.runs.find(r=>r.player===player.id&&r.token===body.runToken);
      if(!run||measurements.scores.some(s=>s.token===run.token))return reply(400,{error:'invalid test token'});
      measurements.scores.push({player:player.id,token:run.token,score:body.score});
      return reply(200,{accepted:true,flagged:false});
    }
    measurements.faults.push('Unexpected fixture HTTP '+m+' '+p);
    return reply(404,{error:'not implemented in room fixture'});
  }
  async function socket(ws){
    // Do not call connectToServer(), even on paths we did not expect.
    const url=new URL(ws.url()),match=roomSocket.exec(url.pathname);
    // Vite's development CSS client still opens its own socket. Keep it idle
    // without forwarding even these requests out of the fixture.
    if(url.protocol==='ws:'&&url.host===new URL(origin).host&&url.pathname==='/'){
      send(ws,{type:'connected'});return;
    }
    const room=url.origin==='wss://11i.xyz'&&match?rooms.get(match[1]):null;
    const player=sessions.get(url.searchParams.get('token'));
    if(!room||!player||url.searchParams.get('projectId')!==projectId||url.searchParams.get('publishableKey')!==publishableKey){
      measurements.faults.push('Unexpected fixture WebSocket '+url.origin+url.pathname);
      return ws.close({code:1008,reason:'fixture socket only'});
    }
    const id=player.id;
    if(!room.players.has(id)&&room.players.size>=room.options.maxPlayers)return ws.close({code:1008,reason:'fixture room full'});
    const member=room.players.get(id)||{playerId:id,displayName:player.displayName,state:{},isHost:id===room.hostPlayerId,connected:true};
    room.players.set(id,member);
    room.sockets.set(id,ws);measurements.sockets.push({code:room.code,id});
    ws.onMessage(raw=>{
      if(room.sockets.get(id)!==ws)return;
      const msg=JSON.parse(String(raw));
      if(msg.type==='room_state'&&id===room.hostPlayerId){
        room.state={...room.state,...msg.patch};
        broadcast(room,{type:'room_state',patch:msg.patch},{omit:id});
      }else if(msg.type==='player_state'){
        member.state={...member.state,...msg.patch};
        broadcast(room,{type:'player_state',playerId:id,patch:msg.patch},{omit:id});
      }else if(msg.type==='event'){
        broadcast(room,{type:'event',event:msg.event,payload:msg.payload,fromPlayerId:id},{omit:id,target:msg.targetPlayerId});
      }else if(msg.type==='ping'){send(ws,{type:'pong',ts:msg.ts});}
      else if(msg.type!=='voice_state'){measurements.faults.push('Unexpected room packet '+msg.type);}
    });
    ws.onClose(()=>memberOut(room,id,ws));
    send(ws,snapshot(room));
    broadcast(room,{type:'player_joined',player:member},{omit:id});
  }
  return {
    measurements,
    async install(context){
      await context.route('**/*',http);
      await context.routeWebSocket('**/*',socket);
      // Use the real SDK in hosted-session mode, but don't introduce the hosted UI
      // into a test of this game's own UI. The null bridge triggers SDK guest auth.
      await context.addInitScript(config=>{
        window.IUIU_CONFIG=config;
        window.iuiu={getSession:async()=>null};
      },{projectId,publishableKey,endpoint});
    },
    async interrupt(roomCode,playerId){
      const room=rooms.get(roomCode),ws=room?.sockets.get(playerId);
      assert.ok(ws,'must interrupt an open fixture socket');
      room.sockets.delete(playerId); // Simulate edge grace before evicting a reconnecting guest.
      await ws.close({code:1012,reason:'test link interruption'});
    },
  };
}
