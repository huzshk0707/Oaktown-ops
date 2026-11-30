/* Daily dashboard: OpsToday owns all task reads; OpsCloud owns the staff session. */
(()=>{'use strict';
 const $=id=>document.getElementById(id),cloud=window.OpsCloud,store=window.OpsToday,M=window.OpsDailyModel,T=window.OpsTodayModel,W=window.OpsReviewedWrite;
 let day=T.today(),record=null,phase='idle',issue='',lastRefresh=null,ticket=0,lastLocalId=null,pickupId=null,highlighted=new Set();
 const readable=()=>!!cloud.user&&store.getState()==='ready'&&!!store.getData();
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n};
 const stamp=value=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'}).format(new Date(value));
 const openTask=id=>window.OpsOperations.openSource('task',id);
 const last=node('span','No successful refresh','daily-last-refresh');last.id='daily-last-refresh';last.hidden=true;$('morning-command-date').after(last);
 $('daily-date').value=day;
 const returnToMorning=node('button','Morning Command Center','button');returnToMorning.type='button';returnToMorning.id='focus-return-morning';returnToMorning.onclick=()=>window.OpsWorkspace.navigate('morning');document.querySelector('.focus-board-tools').append(returnToMorning);
 const planner=$('morning-secondary'),reviews=$('plan-pending-panel'),reviewsHome=document.createComment('Shared plan review panel home');
 reviews.before(reviewsHome);
 function plannerView(open){
  planner.open=open;syncPlannerView();
  (open?$('morning-plan-title'):$('daily-prepare')).focus({preventScroll:true});
 }
 $('daily-prepare').onclick=()=>plannerView(true);
 $('daily-overview').onclick=()=>plannerView(false);
 function syncPlannerView(){
  if(planner.open)$('morning-readiness').before(reviews);else reviewsHome.after(reviews);
  $('daily-prepare').hidden=planner.open;$('daily-overview').hidden=!planner.open;
  $('morning-workflow').classList.toggle('planning-open',planner.open);
 }
 planner.addEventListener('toggle',syncPlannerView);
 function readiness(taskState,access,stale){
  const signed=!!cloud.user,loading=signed&&(taskState==='loading'||phase==='loading');
  $('morning-workflow').dataset.loadState=!signed?'signed-out':stale?'error':loading?'loading':access?'ready':'idle';
  const states=[
   ['access',signed?'ready':'idle',signed?'Verified staff session':'Sign in to begin'],
   ['tasks',!signed?'idle':taskState==='loading'?'loading':access?'ready':'error',!signed?'Awaiting sign-in':taskState==='loading'?'Loading shared tasks':access?'Shared snapshot ready':'Unavailable · retry refresh'],
   ['sod',!signed?'idle':phase==='loading'?'loading':stale?'error':phase==='ready'?(record?'ready':'empty'):'idle',!signed?'Awaiting sign-in':phase==='loading'?'Reading approved SOD':stale?'Unavailable · retry refresh':phase==='ready'?(record?'Approved plan available':'No approved plan yet'):'Awaiting task snapshot']
  ];
  for(const [name,state,label] of states){$('daily-'+name+'-step').dataset.state=state;$('daily-'+name+'-state').textContent=label}
  $('daily-dashboard').setAttribute('aria-busy',String(loading));
 }
 const shiftKey='ops.personal-shift.v1';
 let shift={},cueTarget=null,captureRef=null,captureTask=null;
 try{shift=JSON.parse(sessionStorage.getItem(shiftKey))||{}}catch{}
 function persistShift(){
  try{sessionStorage.setItem(shiftKey,JSON.stringify(shift));return true}catch{return false}
 }
 function eligible(id){
  if(!readable())return false;
  const task=store.getData().tasks.find(t=>t.id===id);
  return task&&!T.hasDependency(task)&&T.classify([task],day).all.length>0;
 }
 function rememberChoice(id){
  if(!eligible(id))return false;
  const same=shift.user===cloud.user.id&&shift.day===day&&shift.calendar===T.today();
  shift={user:cloud.user.id,day,calendar:T.today(),id,cues:same?shift.cues||{}:{}};
  return persistShift();
 }
 function currentShift(){return shift.user===cloud.user?.id&&shift.day===day&&shift.calendar===T.today()}
 function syncCue(){
  const id=window.OpsFocusBoard?.getSelected();
  const allowed=!!eligible(id);
  $('focus-save-cue').disabled=!allowed;$('focus-cue').disabled=!allowed;
  if(cueTarget===(allowed?id:null))return;
  cueTarget=allowed?id:null;
  $('focus-cue').value=currentShift()&&allowed?shift.cues?.[id]||'':'';
  $('focus-cue-state').textContent='';
 }
 window.addEventListener('ops-focus-selection',syncCue);
 $('focus-cue').oninput=()=>{$('focus-cue-state').textContent='Unsaved'};
 $('focus-save-cue').onclick=()=>{
  if(!eligible(cueTarget)||cueTarget!==window.OpsFocusBoard.getSelected())return;
  rememberChoice(cueTarget);shift.cues[cueTarget]=$('focus-cue').value.trim();
  $('focus-cue-state').textContent=persistShift()?'Saved in this tab':'Available until reload';
 };
 $('daily-capture-title').oninput=()=>{
  captureRef=null;captureTask=null;$('daily-capture-state').textContent=$('daily-capture-title').value?'Unsaved':'';
 };
 $('daily-capture').onsubmit=e=>{
  e.preventDefault();const title=$('daily-capture-title').value.trim();
  if(!readable()||!title||captureTask)return;
  const ref=captureRef||'QC-'+crypto.randomUUID();
  const payload=window.OpsMorningModel.taskExport({status:'reviewed',code:'Quick capture',kind:'entry',body:title,receivedAt:new Date().toISOString(),review:{title,action:title,urgency:'normal'}},ref,day);
  if(window.OpsTaskIntakeUI.prepare(payload)){captureRef=ref;$('daily-capture-state').textContent='Unsaved · in Task Intake review'}
  else $('daily-capture-state').textContent='Unsaved · finish the open intake review';
 };
 window.addEventListener('ops-task-intake-saved',event=>{
  const receipt=event.detail?.proposals?.find(p=>p.proposal_ref===captureRef);
  if(receipt){captureTask=receipt.task_id;render();if(readable())store.refresh()}
 });
 function taskTitle(task){return (task.task_code?task.task_code+' · ':'')+(task.task_title||'Untitled task')}
 function taskRow(task,view){
  const F=window.OpsFocusBoardModel,info=task.intake_details||{},schedule=T.scheduled(task);
  const row=node('li',null,'daily-task'),copy=node('div'),button=node('button',taskTitle(task),'daily-task-title');button.type='button';button.onclick=()=>openTask(task.id);
  row.dataset.urgency=F.lane(task,day);
  row.append(copy);
  if(view==='waiting'){
   const who=typeof info.waiting_on==='string'?info.waiting_on.trim():'';
   const reason=typeof info.blocked_reason==='string'?info.blocked_reason.trim():'';
   const blocker=reason?'Blocked · '+reason:task.status==='blocked'?'Blocked · reason not recorded':'Waiting contact not recorded';
   copy.append(button,node('strong',who||'No contact recorded','daily-dependency'));
   if(reason||task.status==='blocked')copy.append(node('span',blocker,'daily-task-meta'));
   if(task.priority==='urgent')copy.append(node('span','Urgent','daily-urgent'));
   const followUp=info.follow_up?.date;
   if(T.validDate(followUp))copy.append(node('span','Follow-up · '+followUp,'daily-task-meta'));
  }else{
   const urgency=F.lane(task,day)==='remaining'&&String(task.priority||'').toLowerCase()==='high'?'High priority · actionable':F.appearance(task,day).label;
   copy.append(button);
   if(view==='attention'){
    copy.append(node('span',urgency+(schedule?' · '+schedule.date:''),'daily-task-meta'));
   }else{
    copy.append(node('span',urgency+' · '+task.status+' · '+(task.assigned_label||task.assigned_user_id||'Unassigned'),'daily-task-meta'));
    const next=info.blocked_reason||info.waiting_on||info.next_action;
    if(next)copy.append(node('p',next));
    if(schedule)copy.append(node('span',schedule.type+' · '+schedule.date,'daily-task-meta'));
    if(highlighted.has(task.id))row.append(node('span','In approved SOD','daily-tag'));
   }
  }
  return row;
 }
 function taskList(host,tasks,empty,{limit=3,view}={}){
  host.replaceChildren();if(!tasks.length){host.append(node('p',empty,'daily-empty'));return}
  const list=node('ul',null,'daily-task-list');
  for(const task of tasks.slice(0,limit))list.append(taskRow(task,view));
  host.append(list);
  if(tasks.length>limit){
   const more=node('button','+'+(tasks.length-limit)+' more','button daily-show-all');
   more.type='button';more.onclick=()=>{
    for(const task of tasks.slice(limit))list.append(taskRow(task,view));
    more.remove();list.children[limit].querySelector('button').focus();
   };
   host.append(more);
  }
 }
 function renderPickup(p){
  const host=$('daily-pickup'),start=$('daily-start'),focus=p?.focus;
  pickupId=focus?.task.id||null;
  host.replaceChildren();
  $('daily-last-task').hidden=true;$('daily-last-task').textContent='';$('daily-last-task').onclick=null;
  $('daily-pickup-title').textContent=focus?.label||'Start here';
  start.disabled=!p?.active.length;
  start.textContent=focus?(focus.label==='Start here'?'Open task →':'Resume task →'):'Open Focus Board →';
  if(!p)return;
  if(!focus){
   host.append(node('p',p.active.length?'Every active task is waiting or blocked.':'No active tasks to pick up.','daily-empty'));
   return;
  }
  const task=focus.task,action=task.intake_details?.next_action;
  const data=store.getData(),unit=data.units.find(u=>u.id===task.unit_id);
  const property=data.properties.find(p=>p.id===(task.property_id||unit?.property_id));
  if(property)host.append(node('p',[property.street_address,unit?.unit_label].filter(Boolean).join(' · '),'daily-pickup-context'));
  const cue=currentShift()?shift.cues?.[task.id]:null;
  host.append(node('h3',taskTitle(task)),node('p',cue||action||'Next action not recorded.',cue?'daily-pickup-action daily-personal-cue':'daily-pickup-action'));
  const lastTask=p.active.find(t=>t.id===shift.id&&eligible(t.id));
  if(!currentShift()&&shift.user===cloud.user.id&&lastTask&&lastTask.id!==task.id){
   const link=$('daily-last-task');link.hidden=false;link.textContent='Last worked on '+taskTitle(lastTask);link.onclick=()=>window.OpsFocusBoard.openTask(lastTask.id);
  }
 }
 function approvedTaskIds(){if(!readable()||!record||phase!=='ready'||day!==T.today())return [];const active=new Set(T.classify(store.getData().tasks,day).all.map(t=>t.id));return record.event_metadata.plan.rows.filter(r=>r.type==='task'&&active.has(r.id)).map(r=>r.id)}
 function renderFocusPlan(){
  const on=window.OpsWorkspace.getRoute().workflow==='focus',p=record?.event_metadata.plan,show=on&&readable()&&phase==='ready'&&day===T.today()&&!!p;
  $('focus-morning-plan').hidden=!show;
  if(show)$('focus-morning-summary').textContent='Approved SOD · revision '+p.revision+' · '+p.workDate+' · '+p.rows.filter(r=>r.type==='task').length+' saved tasks · '+window.OpsMorningModel.planningOnly(p)+' planning-only items. Task order is unchanged.';
 }
 function render(){
  const on=window.OpsWorkspace.getRoute().workflow==='morning',data=store.getData(),access=readable();last.hidden=!on;highlighted=new Set(approvedTaskIds());
  $('daily-dashboard').hidden=!cloud.user;
  const taskState=store.getState(),stale=taskState==='error'||['error','denied'].includes(phase),planState=taskState==='loading'?'loading':taskState==='error'?'error':phase;
  readiness(taskState,access,stale);
  $('daily-prepare').disabled=!access;
  $('daily-state').textContent=!cloud.user?'':taskState==='loading'||phase==='loading'?'Refreshing authorized records…':!access?'Shared task data unavailable. Refresh to retry.':stale?'Refresh incomplete. Last known records are stale; retry Refresh.':issue;
  last.textContent=lastRefresh?'Last successful refresh · '+stamp(lastRefresh)+(stale?' · stale':''):'No successful refresh';
  $('daily-date').disabled=!cloud.user;
  $('daily-brief').hidden=!access;
  const p=access?M.project(data.tasks,day,currentShift()?shift.id:null):null;
  $('daily-active-count').textContent=p?.active.length??'—';
  $('daily-active-label').textContent=p?.active.length===1?' active task':' active tasks';
  $('daily-attention-count').textContent=p?.attention.length??'—';
  $('daily-followup-count').textContent=p?.waiting.length??'—';
  if(p&&currentShift()&&shift.id&&!eligible(shift.id)){shift={};persistShift()}
  renderPickup(p);
  $('daily-capture').hidden=!access;
  if(access&&captureTask&&data.tasks.some(t=>t.id===captureTask)){
   $('daily-capture-state').textContent='Saved to Ops';$('daily-capture-title').value='';captureTask=null;captureRef=null;
  }else if(access&&captureTask)$('daily-capture-state').textContent='Receipt received · awaiting task readback';
  const high=$('daily-high');high.hidden=!p?.high.length;
  high.querySelector('div').replaceChildren();high.querySelector('summary').textContent='High priority · actionable ('+(p?.high.length||0)+')';
  const listed=tasks=>tasks.filter(t=>t.id!==pickupId&&($('daily-last-task').hidden||t.id!==shift.id));
  if(p?.high.length)taskList(high.querySelector('div'),listed(p.high),'Shown above.',{view:'attention',limit:2});
  if(!p){for(const id of ['daily-priorities','daily-assignments','daily-followups'])$(id).replaceChildren()}
  else{
   taskList($('daily-priorities'),listed(p.attention),p.attention.length?'Shown above.':'No overdue, due or urgent tasks.',{view:'attention',limit:2});
   taskList($('daily-followups'),p.waiting,'No waiting or blocked tasks recorded.',{view:'waiting',limit:2});
   const owners=$('daily-assignments');owners.replaceChildren();
   for(const group of p.owners){const section=node('details',null,'daily-owner');section.open=true;section.append(node('summary',group.label+' · '+group.tasks.length+' active'));const list=node('div');taskList(list,group.tasks,'');section.append(list);owners.append(section)}
   if(!p.owners.length)owners.append(node('p','No saved assignments.','daily-empty'));
  }
  const planHost=$('daily-plan');planHost.replaceChildren();
  $('daily-plan-status').textContent=planState==='ready'?(record?'Approved':'No approved SOD'):planState==='loading'?'Loading':planState==='denied'?'Access denied':planState==='error'?'Stale / unavailable':'Not loaded';
  if(record&&access){
   const p=record.event_metadata.plan;
   planHost.append(node('p','Revision '+p.revision+' · approved '+new Date(record.occurred_at).toLocaleString('en-US',{timeZone:'America/New_York'})+' Eastern','daily-task-meta'),node('p','Approving staff · '+record.actor_id,'daily-task-meta'));
   const conflicts=window.OpsMorningModel.conflicts(p,data.tasks,day);if(conflicts.length)planHost.append(node('p','Saved plan context: '+conflicts.join(' ')+' Current task records remain authoritative.','daily-notice'));
   planHost.append(node('pre',p.text,'daily-plan-text'));
   const sources=node('details');sources.append(node('summary','Source references · '+Object.keys(p.sources).length));
   for(const s of Object.values(p.sources)){if(!s||typeof s.label!=='string')continue;const detail=node('p',s.label+' · '+(s.verification||'Verification not recorded')+(s.version?' · version '+s.version:'')+(s.originRef?' · '+s.originRef:''));sources.append(detail)}
   planHost.append(sources,node('p',window.OpsMorningModel.planningOnly(p)+' planning-only items. Approval does not create saved tasks.','daily-task-meta'));
  }else planHost.append(node('p',planState==='ready'?'No valid approved plan is saved for '+day+' Eastern.':planState==='denied'?'Server-reviewed plan access was denied. No saved plan is displayed.':planState==='loading'?'Reading server-reviewed SOD…':'Approved SOD unavailable. Refresh to retry.','daily-empty'));
  $('daily-plan-status').dataset.state=planState==='ready'?(record?'approved':'empty'):planState;
  renderFocusPlan();
 }
 async function refreshPlan(fullSnapshot=false){
  if(!readable())return [];
  const id=++ticket,user=cloud.user.id,selected=day;phase='loading';issue='';render();const rows=[];
  const current=()=>ticket===id&&cloud.user?.id===user&&day===selected;
  try{
   // The server joins journal events to private review receipts; raw JSON is not approval proof.
   for(let offset=0;;offset+=100){
    const page=await window.OpsPlanApi.call('list',{work_date:selected,offset});
    if(!current())return [];
    if(!Array.isArray(page))throw Error('Unexpected approval response');rows.push(...page);if(page.length<100)break;
    if(offset>=9900)throw Error('Approval history needs a narrower read');
   }
   if(!current()||!readable())return [];
   record=M.latest(rows,selected);phase='ready';if(fullSnapshot)lastRefresh=new Date().toISOString();
   if(rows.some(r=>!M.validApproval(r,selected)))issue='Invalid approval records were ignored. The latest valid approved version is displayed.';
   render();return rows;
  }catch(error){
   if(!current())return [];
   phase=[401,403].includes(error.status)?'denied':'error';if(phase==='denied')record=null;
   issue=phase==='denied'?'Staff journal access denied.':'Approved SOD refresh failed. Previous approval, if shown, is stale.';render();return null;
  }
 }
 $('daily-date').onchange=()=>{if(!T.validDate($('daily-date').value)){$('daily-date').value=day;return}day=$('daily-date').value;ticket++;record=null;lastRefresh=null;phase='idle';render();refreshPlan()};
 $('daily-start').onclick=()=>{
  if(!readable())return;
  if(!pickupId)window.OpsWorkspace.navigate('focus');
  else if(!window.OpsFocusBoard.openTask(pickupId))render();
 };
 window.addEventListener('ops-today-state',()=>{if(store.getState()==='error'){ticket++;phase='error'}render()});
 window.addEventListener('ops-sod-change',()=>{const saved=window.OpsSod.getApproved();if(readable()&&M.validApproval(saved,day)&&saved.id!==lastLocalId){lastLocalId=saved.id;if(!record||M.latest([record,saved],day)===saved){record=saved;phase='ready'}}render()});
 window.addEventListener('ops-workspace-change',render);
 window.addEventListener('ops-auth-change',()=>{if(!cloud.user||shift.user!==cloud.user.id){shift={};try{sessionStorage.removeItem(shiftKey)}catch{}}
  cueTarget=null;$('focus-cue').value='';$('focus-cue-state').textContent='';captureRef=null;captureTask=null;$('daily-capture-title').value='';$('daily-capture-state').textContent='';
  ticket++;record=null;lastLocalId=null;phase='idle';lastRefresh=null;issue='';day=T.today();$('daily-date').value=day;render()});
 let eastern=T.today();setInterval(()=>{const next=T.today();if(next!==eastern){const follow=day===eastern;eastern=next;if(follow){day=next;record=null;ticket++;phase='idle';lastRefresh=null;$('daily-date').value=day;render();if(readable())refreshPlan()}}},60000);
 window.OpsDaily=Object.freeze({rememberChoice,refreshPlan,renderFocusPlan,approvedTaskIds});render();
})();
