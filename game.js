"use strict";
const $=id=>document.getElementById(id);
const screens={title:$("titleScreen"),guide:$("guideScreen"),game:$("gameScreen"),result:$("resultScreen")};
const stage=$("stage"), targetLayer=$("targetLayer"), bgLayer=$("bgLayer"), finderContainer=$("finderContainer"), finderHitbox=$("finderHitbox");
const bgm=$("bgm"), shutterSound=$("shutterSound");
const buttons=[ $("shareBtn"),$("registerBtn"),$("retryBtn"),$("homeBtn") ];
const resultButtons=$("resultButtons");
const FILM_MAX=10;
const GAME_ID="game44", GAME_TITLE="むしむしスナップ";
const GAME_URL="https://afoolhippo.github.io/game44/";
const SUPABASE_URL="https://gmncxnybsovlallxgnkd.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_ly3h5OhL8HDSHhYdmJq_Fw_9pG3mhla";
let db=null;
try{if(window.supabase)db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);}catch(e){console.warn("記録登録の初期化に失敗",e);}
const BUGS = [
  { key:"butterfly", name:"モンシロチョウ", icon:"🦋", point:50, row:0, col:0, weight:18 },
  { key:"bee", name:"ミツバチ", icon:"🐝", point:80, row:0, col:1, weight:16 },
  { key:"ladybug", name:"テントウムシ", icon:"🐞", point:100, row:0, col:2, weight:14 },
  { key:"caterpillar", name:"イモムシ", icon:"🐛", point:50, row:1, col:0, weight:18 },
  { key:"grasshopper", name:"バッタ", icon:"🦗", point:120, row:1, col:1, weight:12 },
  { key:"dragonfly", name:"トンボ", icon:"🪰", point:150, row:1, col:2, weight:10 },
  { key:"beetle", name:"カブトムシ", icon:"🪲", point:300, row:2, col:0, weight:5 },
  { key:"stag", name:"クワガタ", icon:"🪲", point:350, row:2, col:1, weight:4 },
  { key:"jewel", name:"タマムシ", icon:"✨", point:500, row:2, col:2, weight:2 }
];
let state=null, screenName="title", runId=0, result=null, revealTimer=null, enableTimer=null;
let buttonsReady=false, registration="idle";
const rand=(min,max)=>Math.random()*(max-min)+min;
const jewelBonus=bug=>bug.key==="jewel"?200:0;
const basePoints=bug=>bug.point+jewelBonus(bug);

function playAudio(audio, restart=false){
  try{if(restart)audio.currentTime=0;const p=audio.play();if(p)p.catch(()=>{});}catch(e){}
}
function stopAudio(audio){try{audio.pause();audio.currentTime=0;}catch(e){}}
bgm.volume=.65;shutterSound.volume=.85;

// PNG is the original asset name; accept WebP if the PNG is absent.
function imageFallback(el,webp){
  const fallback=()=>{if(!el.dataset.fallback){el.dataset.fallback="1";el.src=webp;}};
  el.addEventListener("error",fallback);
  if(el.complete&&!el.naturalWidth)fallback();
}
imageFallback($("titleImage"),"title.webp");
imageFallback($("resultImage"),"result.webp");
imageFallback($("cameraFrame"),"camera_frame.webp");
function backgroundFallback(png,webp,apply){
  const img=new Image();img.onerror=()=>{const alternative=new Image();alternative.onload=()=>apply(webp);alternative.src=webp;};img.src=png;
}
backgroundFallback("bugs.png","bugs.webp",url=>document.documentElement.style.setProperty("--bug-sheet",'url("'+url+'")'));
backgroundFallback("bg_field.png","bg_field.webp",url=>bgLayer.style.backgroundImage='url("'+url+'")');

function buildBugGrid(){
  const grid=$("bugGrid");
  BUGS.forEach(bug=>{
    const card=document.createElement("div");card.className="bug-card"+(basePoints(bug)>=300?" high":"");
    const sprite=document.createElement("div");sprite.className="bug-sprite";sprite.style.backgroundPosition=`${bug.col*50}% ${bug.row*50}%`;sprite.setAttribute("aria-hidden","true");
    const name=document.createElement("div");name.className="bug-name";name.textContent=bug.name;
    const points=document.createElement("div");points.className="bug-point";points.textContent=basePoints(bug)+" pt";
    card.append(sprite,name,points);grid.append(card);
  });
}
buildBugGrid();

function cancelResultButtons(){
  clearTimeout(revealTimer);clearTimeout(enableTimer);revealTimer=enableTimer=null;
  buttonsReady=false;resultButtons.classList.remove("revealing","ready");resultButtons.setAttribute("aria-hidden","true");
  buttons.forEach(btn=>btn.disabled=true);
}
function resetResult(){
  cancelResultButtons();
  result=null;registration="idle";$("registerBtn").textContent="記録を登録";
  $("resultScore").textContent="";$("resultStars").replaceChildren();$("resultTitle").textContent="";
}
function stopGame(){
  if(state){state.playing=false;cancelAnimationFrame(state.loopId);clearTimeout(state.endTimer);state.cleanupTimers.forEach(clearTimeout);state.dragging=false;}
  activePointer=null;
  stopAudio(bgm);stopAudio(shutterSound);
}
function showScreen(name){
  if(screenName==="result"&&name!=="result")cancelResultButtons();
  if(name!=="game")stopAudio(bgm);
  Object.values(screens).forEach(el=>el.classList.remove("active"));
  screens[name].classList.add("active");screens[name].scrollTop=0;screenName=name;
}
function returnTitle(){
  stopGame();runId++;resetResult();targetLayer.replaceChildren();state=null;showScreen("title");
}
function showGuide(){
  showScreen("guide");
}
function startGame(){
  stopGame();resetResult();runId++;
  state={playing:true,score:0,film:FILM_MAX,bgX:0,lastTime:performance.now(),spawnTimer:0,targets:[],loopId:null,endTimer:null,cleanupTimers:[],finderY:.5,dragging:false,dragStartY:0,dragStartFinderY:.5};
  targetLayer.replaceChildren();$("scoreText").textContent="SCORE 0";$("message").textContent="📸 残り "+FILM_MAX+"枚";$("scorePopup").textContent="";$("scorePopup").classList.remove("show");$("flash").classList.remove("flash-on");
  bgLayer.style.backgroundPositionX="0px";$("shootBtn").disabled=false;
  showScreen("game");updateFinderPosition();playAudio(bgm,true);state.loopId=requestAnimationFrame(gameLoop);
}
function gameLoop(now){
  if(!state||!state.playing)return;
  const dt=Math.min((now-state.lastTime)/1000,.05);state.lastTime=now;
  state.bgX-=45*dt;bgLayer.style.backgroundPositionX=state.bgX+"px";state.spawnTimer-=dt;
  if(state.spawnTimer<=0){spawnBug();state.spawnTimer=rand(.35,.8);}
  updateTargets(dt);state.loopId=requestAnimationFrame(gameLoop);
}
function weightedChoice(arr){
  let r=Math.random()*arr.reduce((sum,bug)=>sum+bug.weight,0);
  for(const bug of arr){r-=bug.weight;if(r<=0)return bug;}return arr[0];
}
function getBugSize(bug){
  const original=({bee:60,dragonfly:88,beetle:86,stag:86,jewel:80})[bug.key]||72;
  return original*Math.min(1,stage.clientWidth/390);
}
function getBugSpeed(bug){
  if(bug.key==="dragonfly")return rand(120,180);
  if(bug.key==="bee")return rand(100,150);
  if(bug.key==="caterpillar")return rand(25,40);
  if(["beetle","stag","jewel"].includes(bug.key))return rand(40,70);
  return rand(60,110);
}
function getSpawnY(bug,size){
  const h=stage.clientHeight;
  const ground=["caterpillar","grasshopper","beetle","stag","jewel","ladybug"].includes(bug.key);
  const bottom=h-($("controls").offsetHeight+34);
  return Math.max(0,Math.min(rand(h*(ground ? .52 : .22),h*(ground ? .76 : .64)),bottom-size));
}
function spawnBug(){
  const bug=weightedChoice(BUGS),el=document.createElement("div"),size=getBugSize(bug);
  const x=stage.clientWidth+40,y=getSpawnY(bug,size);
  el.className="target"+(bug.key==="jewel"?" rare":"");
  Object.assign(el.style,{width:size+"px",height:size+"px",left:x+"px",top:y+"px",backgroundPosition:`${bug.col*50}% ${bug.row*50}%`});
  targetLayer.append(el);
  state.targets.push({bug,el,x,y,size,speed:getBugSpeed(bug),bob:Math.random()*10,captured:false});
}
function updateTargets(dt){
  state.targets.forEach(t=>{
    if(t.captured)return;
    t.x-=t.speed*dt;t.bob+=dt*4;
    let offset=Math.sin(t.bob)*8;
    if(t.bug.key==="grasshopper")offset=-Math.abs(Math.sin(t.bob*1.8))*20;
    if(["bee","dragonfly"].includes(t.bug.key))offset=Math.sin(t.bob*2)*10;
    t.el.style.left=t.x+"px";t.el.style.top=(t.y+offset)+"px";
  });
  state.targets=state.targets.filter(t=>{if(t.x < -150){t.el.remove();return false;}return true;});
}
function updateFinderPosition(){
  if(!state)return;
  state.finderY=Math.max(.22,Math.min(.78,state.finderY));
  finderContainer.style.top=(state.finderY*100)+"%";
}
function center(rect){return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};}
function getHitBugs(){
  const box=finderHitbox.getBoundingClientRect();
  return state.targets.filter(t=>{
    if(t.captured)return false;
    const p=center(t.el.getBoundingClientRect());
    return p.x>box.left&&p.x<box.right&&p.y>box.top&&p.y<box.bottom;
  });
}
function getCenterBonus(hit){
  const box=finderHitbox.getBoundingClientRect(),a=center(box),b=center(hit.el.getBoundingClientRect());
  const d=Math.hypot(a.x-b.x,a.y-b.y),scale=box.width/180;
  return d<35*scale?200:d<70*scale?100:0;
}
function showScorePopup(text){
  const el=$("scorePopup");el.textContent=text;el.classList.remove("show");void el.offsetWidth;el.classList.add("show");
}
function shoot(){
  if(!state||!state.playing||state.film<=0)return;
  const thisRun=runId;
  state.film--;playAudio(shutterSound,true);
  const flash=$("flash");flash.classList.remove("flash-on");void flash.offsetWidth;flash.classList.add("flash-on");
  const hits=getHitBugs();let add=0;
  if(hits.length===0){$("message").textContent=`からぶり！ 📸 残り ${state.film}枚`;showScorePopup("MISS");}
  else{
    hits.forEach(hit=>{add+=basePoints(hit.bug)+getCenterBonus(hit);hit.captured=true;hit.el.classList.add("captured");});
    if(hits.length>=2)add+=120*(hits.length-1);
    state.score+=add;$("scoreText").textContent="SCORE "+state.score;
    $("message").textContent=hits.map(h=>h.bug.icon).join("")+" +"+add+"　📸 残り "+state.film+"枚";showScorePopup("+"+add);
    const timer=setTimeout(()=>{if(runId!==thisRun||!state)return;hits.forEach(hit=>hit.el.remove());state.targets=state.targets.filter(t=>!hits.includes(t));},450);
    state.cleanupTimers.push(timer);
  }
  if(state.film===0){$("shootBtn").disabled=true;state.endTimer=setTimeout(()=>{if(runId===thisRun)endGame();},hits.length?750:650);}
}
function getRank(score){
  if(score>=2500)return {title:"むしスナップ名人",stars:3};
  if(score>=1000)return {title:"むしカメラマン",stars:2};
  return {title:"むしともだち",stars:1};
}
function endGame(){
  if(!state||!state.playing)return;
  stopGame();
  const rank=getRank(state.score);
  result=Object.freeze({run:runId,score:state.score,title:rank.title,stars:rank.stars});
  $("resultScore").textContent=result.score.toLocaleString("ja-JP")+" 点";
  $("resultTitle").textContent=result.title;
  const stars=$("resultStars");stars.replaceChildren();stars.setAttribute("aria-label","星"+result.stars+"つ");
  for(let i=0;i<3;i++){const span=document.createElement("span");span.className=i<result.stars?"earned":"unearned";span.textContent=i<result.stars?"★":"☆";stars.append(span);}
  showScreen("result");showResultButtons(result);
}
function showResultButtons(snapshot){
  cancelResultButtons();
  revealTimer=setTimeout(()=>{
    if(screenName!=="result"||result!==snapshot)return;
    resultButtons.classList.add("revealing");
    enableTimer=setTimeout(()=>{
      if(screenName!=="result"||result!==snapshot)return;
      buttonsReady=true;resultButtons.classList.add("ready");resultButtons.setAttribute("aria-hidden","false");
      buttons.forEach(btn=>btn.disabled=false);
      $("registerBtn").disabled=registration!=="idle";
    },350);
  },1500);
}
function shareResult(){
  if(!buttonsReady||!result)return;
  const text=`草むらで虫たちをパシャリ！📸🐞
${result.score}点
無料ブラウザゲーム「${GAME_TITLE}」
${GAME_URL}
#むしむしスナップ
#カバゲーセン`;
  window.open("https://twitter.com/intent/tweet?text="+encodeURIComponent(text),"_blank","noopener,noreferrer");
}
async function registerResult(){
  if(!buttonsReady||!result||registration!=="idle")return;
  if(!db){alert("登録に失敗しました");return;}
  const input=prompt("ニックネームを入力してね","匿名カバ");
  if(input===null||!input.trim())return;
  const nickname=input.trim(),snapshot=result,btn=$("registerBtn");
  registration="pending";btn.disabled=true;btn.textContent="登録中...";
  try{
    const {error}=await db.from("kaba_scores").insert({game_id:GAME_ID,game_title:GAME_TITLE,nickname,rank_title:snapshot.title,score:snapshot.score});
    if(error)throw error;
    if(result!==snapshot||screenName!=="result")return;
    registration="done";btn.textContent="登録済み";btn.disabled=true;alert("記録を登録しました！");
  }catch(e){
    console.error("記録登録に失敗",e);
    if(result!==snapshot||screenName!=="result")return;
    registration="idle";btn.textContent="記録を登録";btn.disabled=!buttonsReady;alert("登録に失敗しました");
  }
}

$("startBtn").addEventListener("click",showGuide);
$("titleImage").addEventListener("click",showGuide);
$("guideBackBtn").addEventListener("click",returnTitle);
$("gameStartBtn").addEventListener("click",startGame);
$("shootBtn").addEventListener("click",shoot);
$("backBtn").addEventListener("click",returnTitle);
$("retryBtn").addEventListener("click",()=>{if(buttonsReady)returnTitle();});
$("shareBtn").addEventListener("click",shareResult);
$("registerBtn").addEventListener("click",registerResult);
$("homeBtn").addEventListener("click",()=>{if(buttonsReady)location.href="https://afoolhippo.github.io/home/?skipTitle=1";});

let activePointer=null;
stage.addEventListener("pointerdown",e=>{
  if(!state||!state.playing||e.target.closest("button")||activePointer!==null)return;
  activePointer=e.pointerId;state.dragging=true;state.dragStartY=e.clientY;state.dragStartFinderY=state.finderY;
  try{stage.setPointerCapture(e.pointerId);}catch(e){}
});
stage.addEventListener("pointermove",e=>{
  if(!state||!state.dragging||e.pointerId!==activePointer)return;
  state.finderY=state.dragStartFinderY+(e.clientY-state.dragStartY)/Math.max(1,stage.clientHeight);updateFinderPosition();
});
function endDrag(e){if(e.pointerId===activePointer){activePointer=null;if(state)state.dragging=false;}}
stage.addEventListener("pointerup",endDrag);stage.addEventListener("pointercancel",endDrag);stage.addEventListener("lostpointercapture",endDrag);
window.addEventListener("blur",()=>{activePointer=null;if(state)state.dragging=false;});
window.addEventListener("resize",()=>{if(state&&state.playing)updateFinderPosition();});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){bgm.pause();if(state)state.dragging=false;activePointer=null;}
  else if(screenName==="game"&&state?.playing)playAudio(bgm);
});
showScreen("title");
