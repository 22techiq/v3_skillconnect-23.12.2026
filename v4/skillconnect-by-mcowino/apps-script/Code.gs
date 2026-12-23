/**
 * SkillConnect by McOwino — Apps Script backend
 * Create a Google Sheet, set SCRIPT properties, paste this file, then run setup().
 * Required Script Properties:
 * GATEWAY_SECRET, SPREADSHEET_ID, INTASEND_PUBLISHABLE_KEY, INTASEND_WEBHOOK_CHALLENGE
 * Optional: PLATFORM_COMMISSION_RATE (default 0.10), ADMIN_EMAILS (comma-separated)
 */
const SHEETS = {
  Users:["user_id","name","email","password_hash","salt","role","status","created_at"],
  Sessions:["token_hash","user_id","expires_at","created_at"],
  Projects:["project_id","client_id","title","category","description","budget","currency","budget_type","delivery_days","status","created_at"],
  Proposals:["proposal_id","project_id","freelancer_id","message","amount","currency","delivery_days","status","created_at"],
  Contracts:["contract_id","project_id","client_id","freelancer_id","proposal_id","amount","currency","status","payment_id","delivery_status","delivery_notes","delivery_url","created_at","completed_at","platform_fee","freelancer_net"],
  Payments:["payment_id","contract_id","invoice_id","provider_ref","checkout_id","amount","currency","status","raw_event","created_at","updated_at"],
  Messages:["message_id","contract_id","sender_id","recipient_id","body","created_at"],
  Deliveries:["delivery_id","contract_id","freelancer_id","notes","file_url","status","created_at"],
  Reviews:["review_id","contract_id","reviewer_id","reviewee_id","rating","comment","created_at"],
  Withdrawals:["withdrawal_id","freelancer_id","amount","currency","destination","status","admin_note","created_at","processed_at"],
  Notifications:["notification_id","user_id","title","body","read","created_at"],
  Disputes:["dispute_id","contract_id","raised_by","reason","details","status","resolution","created_at","resolved_at"],
  AuditLogs:["log_id","actor_id","action","entity_type","entity_id","metadata","created_at"]
};
function setup(){
  const p=PropertiesService.getScriptProperties(), id=p.getProperty("SPREADSHEET_ID");
  if(!id) throw new Error("Set SPREADSHEET_ID in Script Properties first.");
  const ss=SpreadsheetApp.openById(id);
  Object.keys(SHEETS).forEach(n=>{
    let sh=ss.getSheetByName(n)||ss.insertSheet(n);
    if(sh.getLastRow()===0){sh.appendRow(SHEETS[n]);}
    else {
      const existing=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String);
      SHEETS[n].forEach(col=>{if(existing.indexOf(col)<0){sh.getRange(1,sh.getLastColumn()+1).setValue(col);existing.push(col);}});
    }
    sh.setFrozenRows(1);
  });
  return "SkillConnect sheets ready.";
}
function doPost(e){
  try{
    const req=JSON.parse((e.postData&&e.postData.contents)||"{}");
    const props=PropertiesService.getScriptProperties();
    if(!safeEqual(req.gateway_secret||"",props.getProperty("GATEWAY_SECRET")||"")) return out({error:"Unauthorized gateway"});
    const result=route_(req);
    return out(result);
  }catch(err){return out({error:err.message||"Server error"});}
}
function doGet(){
  try {
    sheet_("Users");
    return out({service:"SkillConnect API",status:"online",database:"connected",version:"2.1"});
  } catch(err) {
    return out({service:"SkillConnect API",status:"degraded",database:"error",error:String(err&&err.message||err),version:"2.1"});
  }
}
function route_(req){
  const a=req.action,p=req.payload||{};
  if(a==="register")return register_(p);
  if(a==="login")return login_(p);
  if(a==="logout")return logout_(req);
  if(a==="projects/list")return listProjects_(p);
  if(a==="projects/get")return getProject_(p);
  if(a==="projects/mine")return mineProjects_(req);
  if(a==="projects/close")return closeProject_(req,p);
  if(a==="projects/create")return createProject_(req,p);
  if(a==="proposals/create")return createProposal_(req,p);
  if(a==="dashboard/get")return dashboard_(req);
  if(a==="payments/create")return createPayment_(req,p);
  if(a==="payments/webhook")return webhook_(req,p);
  if(a==="contracts/complete")return completeContract_(req,p);
  if(a==="withdrawals/create")return createWithdrawal_(req,p);
  if(a==="admin/overview")return adminOverview_(req);
  if(a==="admin/withdrawals")return adminWithdrawals_(req);
  if(a==="admin/disputes")return adminDisputes_(req);
  if(a==="proposals/list")return listProposals_(req,p);
  if(a==="proposals/decision")return decideProposal_(req,p);
  if(a==="contracts/list")return listContracts_(req);
  if(a==="contracts/deliver")return deliverContract_(req,p);
  if(a==="contracts/revision")return revisionContract_(req,p);
  if(a==="messages/list")return listMessages_(req,p);
  if(a==="messages/send")return sendMessage_(req,p);
  if(a==="disputes/create")return createDispute_(req,p);
  if(a==="reviews/create")return createReview_(req,p);
  if(a==="notifications/list")return listNotifications_(req);
  if(a==="notifications/read")return readNotification_(req,p);
  if(a==="withdrawals/list")return listWithdrawals_(req);
  if(a==="admin/withdrawal")return adminWithdrawal_(req,p);
  if(a==="admin/dispute")return adminDispute_(req,p);
  throw new Error("Unknown action");
}
function register_(p){
  const email=String(p.email||"").trim().toLowerCase(),name=String(p.name||"").trim(),role=p.role;
  if(!email||!email.includes("@")||name.length<2||!["client","freelancer"].includes(role)||String(p.password||"").length<10)throw new Error("Enter a valid name, email, role and password of at least 10 characters.");
  if(find_("Users","email",email))throw new Error("An account with this email already exists.");
  const salt=Utilities.getUuid()+Utilities.getUuid(),hash=hash_(p.password,salt),id=uuid_();
  append_("Users",{user_id:id,name,email,password_hash:hash,salt,role,status:"active",created_at:now_()});
  return createSession_(id,{user_id:id,name,email,role});
}
function login_(p){
  const email=String(p.email||"").trim().toLowerCase(),cache=CacheService.getScriptCache(),key="login:"+sha_(email),tries=Number(cache.get(key)||0);
  if(tries>=8)throw new Error("Too many sign-in attempts. Try again in 15 minutes.");
  const u=find_("Users","email",email),password=String(p.password||"");
  if(!u){cache.put(key,String(tries+1),900);throw new Error("Email or password is incorrect.");}
  const currentHash=hash_(password,u.salt),legacyHash=sha_(u.salt+"|"+password);
  if(!safeEqual(currentHash,u.password_hash)&&!safeEqual(legacyHash,u.password_hash)){cache.put(key,String(tries+1),900);throw new Error("Email or password is incorrect.");}
  if(safeEqual(legacyHash,u.password_hash))update_("Users","user_id",u.user_id,{password_hash:currentHash});
  if(u.status!=="active")throw new Error("This account is not active. Contact support.");
  cache.remove(key);return createSession_(u.user_id,{user_id:u.user_id,name:u.name,email:u.email,role:u.role});
}
function createSession_(id,user){
  const token=Utilities.getUuid().replace(/-/g,"")+Utilities.getUuid().replace(/-/g,""),expires=new Date(Date.now()+1000*60*60*24*7).toISOString();
  append_("Sessions",{token_hash:sha_(token),user_id:id,expires_at:expires,created_at:now_()});
  return {token,user};
}
function auth_(req){
  const token=String(req.token||"");if(!token)throw new Error("Please sign in.");
  const s=find_("Sessions","token_hash",sha_(token));
  if(!s||new Date(s.expires_at)<new Date())throw new Error("Session expired. Please sign in again.");
  const u=find_("Users","user_id",s.user_id);if(!u||u.status!=="active")throw new Error("Account unavailable.");
  return u;
}
function listProjects_(p){
  let rows=all_("Projects").filter(x=>x.status==="open");
  const q=String(p.query||"").toLowerCase(),cat=String(p.category||"");
  if(q)rows=rows.filter(x=>(x.title+" "+x.description+" "+x.category).toLowerCase().includes(q));
  if(cat)rows=rows.filter(x=>x.category===cat);
  rows.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  return {projects:rows.slice(0,Math.min(50,Math.max(1,Number(p.limit)||12)))};
}
function getProject_(p){const x=find_("Projects","project_id",p.project_id);if(!x)throw new Error("Project not found.");return {project:x};}
function createProject_(req,p){
  const u=auth_(req);if(u.role!=="client")throw new Error("Only client accounts can publish projects.");
  if(String(p.title||"").trim().length<5||String(p.description||"").trim().length<25||Number(p.budget)<=0)throw new Error("Provide a clear title, description (at least 25 characters) and positive budget.");
  const x={project_id:uuid_(),client_id:u.user_id,title:String(p.title).trim(),category:String(p.category||"Other"),description:String(p.description).trim(),budget:Number(p.budget),currency:currency_(p.currency),budget_type:p.budget_type==="Hourly"?"Hourly":"Fixed",delivery_days:Math.max(1,Number(p.delivery_days)||7),status:"open",created_at:now_()};
  append_("Projects",x);audit_(u.user_id,"project.created","project",x.project_id,{});return {project:x};
}
function createProposal_(req,p){
  const u=auth_(req);if(u.role!=="freelancer")throw new Error("Only freelancers can submit proposals.");
  const project=find_("Projects","project_id",p.project_id);if(!project||project.status!=="open")throw new Error("This project is not accepting proposals.");
  if(String(p.message||"").trim().length<20||Number(p.amount)<=0)throw new Error("Write a proposal of at least 20 characters and enter a valid quote.");
  if(all_("Proposals").some(x=>x.project_id===project.project_id&&x.freelancer_id===u.user_id))throw new Error("You have already submitted a proposal.");
  const x={proposal_id:uuid_(),project_id:project.project_id,freelancer_id:u.user_id,message:String(p.message).trim(),amount:Number(p.amount),currency:currency_(p.currency),delivery_days:Math.max(1,Number(p.delivery_days)||1),status:"submitted",created_at:now_()};
  append_("Proposals",x);notify_(project.client_id,"New proposal received",u.name+" submitted a proposal for "+project.title);return {proposal:x};
}
function dashboard_(req){
  const u=auth_(req),projects=all_("Projects"),props=all_("Proposals"),contracts=all_("Contracts");
  return {user:{user_id:u.user_id,name:u.name,email:u.email,role:u.role},stats:{open_projects:projects.filter(x=>x.status==="open"&&(u.role!=="client"||x.client_id===u.user_id)).length,proposals:props.filter(x=>x.freelancer_id===u.user_id).length,active_contracts:contracts.filter(x=>(x.client_id===u.user_id||x.freelancer_id===u.user_id)&&["awaiting_payment","in_progress","revision_requested"].includes(x.status)).length,earnings:contracts.filter(x=>x.freelancer_id===u.user_id&&x.status==="completed").reduce((s,x)=>s+Number(x.freelancer_net||0),0)}};
}
function createPayment_(req,p){
  const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);
  if(!c||c.client_id!==u.user_id||c.status!=="awaiting_payment")throw new Error("Contract is not available for payment.");
  const props=PropertiesService.getScriptProperties(),pub=props.getProperty("INTASEND_PUBLISHABLE_KEY");
  if(!pub)throw new Error("Payment gateway is not configured. Add INTASEND_PUBLISHABLE_KEY to Apps Script properties.");
  const previous=all_("Payments").filter(x=>x.contract_id===c.contract_id&&x.status==="pending").sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];
  if(previous){try{const saved=JSON.parse(previous.raw_event||"{}");if(saved.url)return {checkout_url:saved.url,checkout_id:previous.checkout_id,payment_record_id:previous.payment_id};}catch(_){}}
  const payload={amount:Number(c.amount),currency:c.currency,email:u.email,first_name:String(u.name).split(" ")[0],last_name:String(u.name).split(" ").slice(1).join(" ")||"Client",api_ref:c.contract_id,redirect_url:"https://22skillconnect.vercel.app/payment-return.html"};
  if(p.phone_number)payload.phone_number=String(p.phone_number);
  const r=UrlFetchApp.fetch("https://api.intasend.com/api/v1/checkout/",{method:"post",contentType:"application/json",headers:{"X-IntaSend-Public-API-Key":pub},payload:JSON.stringify(payload),muteHttpExceptions:true});
  let data={};try{data=JSON.parse(r.getContentText()||"{}");}catch(_){}
  if(r.getResponseCode()<200||r.getResponseCode()>=300||!data.url)throw new Error(data.detail||data.message||"Could not initialize IntaSend checkout.");
  const id=uuid_();append_("Payments",{payment_id:id,contract_id:c.contract_id,invoice_id:"",provider_ref:"",checkout_id:data.id||"",amount:c.amount,currency:c.currency,status:"pending",raw_event:JSON.stringify(data),created_at:now_(),updated_at:now_()});
  return {checkout_url:data.url,checkout_id:data.id,payment_record_id:id};
}
function webhook_(req,p){
  const props=PropertiesService.getScriptProperties(),challenge=String(props.getProperty("INTASEND_WEBHOOK_CHALLENGE")||"");
  if(!challenge||!safeEqual(String(p.challenge||""),challenge))throw new Error("Invalid IntaSend webhook challenge.");
  if(p.topic&&p.topic!=="collection_event")return {received:true,ignored:true};
  const c=find_("Contracts","contract_id",String(p.api_ref||""));if(!c)throw new Error("Contract reference not found.");
  const pay=all_("Payments").filter(x=>x.contract_id===c.contract_id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];if(!pay)throw new Error("Payment record not found.");
  const state=String(p.state||"").toUpperCase(),paid=state==="COMPLETE",amount=Number(p.value),currency=String(p.currency||"").toUpperCase();
  if(paid&&(Math.abs(amount-Number(c.amount))>0.009||currency!==String(c.currency).toUpperCase()))throw new Error("Payment amount or currency does not match contract.");
  if(pay.status!=="paid"){
    update_("Payments","payment_id",pay.payment_id,{invoice_id:String(p.invoice_id||""),provider_ref:String(p.provider_ref||p.mpesa_reference||""),status:paid?"paid":(["FAILED","CANCELED"].includes(state)?"failed":"pending"),raw_event:JSON.stringify(p),updated_at:now_()});
    if(paid&&c.status==="awaiting_payment"){update_("Contracts","contract_id",c.contract_id,{status:"in_progress",payment_id:pay.payment_id});notify_(c.freelancer_id,"Project funded","Payment confirmed. You can begin work.");}
  }
  return {received:true,paid};
}
function completeContract_(req,p){
  const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||c.client_id!==u.user_id)throw new Error("Contract not found.");
  if(c.status!=="in_progress"||c.delivery_status!=="submitted")throw new Error("A submitted delivery on an active contract is required before completion.");
  const rate=Math.min(0.5,Math.max(0,Number(PropertiesService.getScriptProperties().getProperty("PLATFORM_COMMISSION_RATE")||0.10))),fee=Math.round(Number(c.amount)*rate*100)/100;
  update_("Contracts","contract_id",c.contract_id,{status:"completed",completed_at:now_(),platform_fee:fee,freelancer_net:Number(c.amount)-fee});
  notify_(c.freelancer_id,"Project approved","Your project was approved. Earnings are recorded subject to withdrawal review.");
  return {completed:true,platform_fee:fee,freelancer_net:Number(c.amount)-fee};
}
function createWithdrawal_(req,p){
  const u=auth_(req);if(u.role!=="freelancer")throw new Error("Freelancer account required.");
  const amount=Number(p.amount),destination=String(p.destination||"").trim();if(!isFinite(amount)||amount<=0||destination.length<5)throw new Error("Enter a valid withdrawal amount and payout destination.");
  const currency=currency_(p.currency);
  const available=all_("Contracts").filter(x=>x.freelancer_id===u.user_id&&x.status==="completed"&&String(x.currency)===currency).reduce((s,x)=>s+Number(x.freelancer_net||0),0);
  const pending=all_("Withdrawals").filter(x=>x.freelancer_id===u.user_id&&String(x.currency)===currency&&["pending","approved","processing","paid"].includes(x.status)).reduce((s,x)=>s+Number(x.amount),0);
  if(amount>available-pending)throw new Error("Insufficient recorded available earnings.");
  const w={withdrawal_id:uuid_(),freelancer_id:u.user_id,amount,currency:currency,destination:destination,status:"pending",created_at:now_(),processed_at:""};
  append_("Withdrawals",w);return {withdrawal:w};
}
function adminOverview_(req){
  const u=auth_(req),admins=(PropertiesService.getScriptProperties().getProperty("ADMIN_EMAILS")||"").toLowerCase().split(",").map(x=>x.trim());
  if(!admins.includes(u.email.toLowerCase()))throw new Error("Administrator access required.");
  return {users:all_("Users").length,projects:all_("Projects").length,proposals:all_("Proposals").length,payments:all_("Payments").length,pending_withdrawals:all_("Withdrawals").filter(x=>x.status==="pending").length,open_disputes:all_("Disputes").filter(x=>x.status==="open").length,commission:all_("Contracts").filter(x=>x.status==="completed").reduce((s,x)=>s+Number(x.platform_fee||0),0)};
}
function notify_(id,title,body){append_("Notifications",{notification_id:uuid_(),user_id:id,title,body,read:false,created_at:now_()});}
function audit_(actor,action,type,id,meta){append_("AuditLogs",{log_id:uuid_(),actor_id:actor,action,entity_type:type,entity_id:id,metadata:JSON.stringify(meta),created_at:now_()});}
function sheet_(n){const id=PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");return SpreadsheetApp.openById(id).getSheetByName(n);}
function all_(n){const sh=sheet_(n),v=sh.getDataRange().getValues();if(v.length<2)return [];const h=v[0];return v.slice(1).filter(r=>r.some(x=>x!=="")).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i] instanceof Date?r[i].toISOString():r[i]])));}
function find_(n,k,val){return all_(n).find(x=>String(x[k])===String(val));}
function append_(n,obj){const sh=sheet_(n),h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];sh.appendRow(h.map(k=>obj[k]===undefined?"":obj[k]));}
function update_(n,k,val,patch){const sh=sheet_(n),v=sh.getDataRange().getValues(),h=v[0],ki=h.indexOf(k);for(let i=1;i<v.length;i++){if(String(v[i][ki])===String(val)){Object.keys(patch).forEach(x=>{const j=h.indexOf(x);if(j>=0)sh.getRange(i+1,j+1).setValue(patch[x]);});return;}}throw new Error("Record not found.");}
function hash_(p,s){let h=sha_(s+"|"+p);for(let i=0;i<8000;i++)h=sha_(s+"|"+h+"|"+p);return h;}
function sha_(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(s),Utilities.Charset.UTF_8).map(b=>(b+256).toString(16).slice(-2)).join("");}
function safeEqual(a,b){if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function uuid_(){return Utilities.getUuid();}
function now_(){return new Date().toISOString();}
function currency_(c){c=String(c||"USD").toUpperCase();return ["USD","KES","EUR","GBP","CAD","AUD","INR","ZAR","NGN","GHS","UGX","TZS"].includes(c)?c:"USD";}
function out(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);}
function listProposals_(req,p){const u=auth_(req),pr=find_("Projects","project_id",p.project_id);if(!pr||pr.client_id!==u.user_id)throw new Error("Project not found.");return {proposals:all_("Proposals").filter(x=>x.project_id===pr.project_id).map(x=>Object.assign({},x,{freelancer_name:(find_("Users","user_id",x.freelancer_id)||{}).name||"Freelancer"}))};}
function decideProposal_(req,p){const u=auth_(req),x=find_("Proposals","proposal_id",p.proposal_id);if(!x)throw new Error("Proposal not found.");const pr=find_("Projects","project_id",x.project_id);if(!pr||pr.client_id!==u.user_id||pr.status!=="open")throw new Error("You cannot decide on this proposal.");if(x.status!=="submitted")throw new Error("Proposal already processed.");if(p.decision==="reject"){update_("Proposals","proposal_id",x.proposal_id,{status:"rejected"});notify_(x.freelancer_id,"Proposal update","Your proposal was not selected.");return {success:true};}if(p.decision!=="accept")throw new Error("Invalid decision.");if(all_("Contracts").some(c=>c.project_id===pr.project_id&&c.status!=="cancelled"))throw new Error("A contract already exists for this project.");const c={contract_id:uuid_(),project_id:pr.project_id,client_id:u.user_id,freelancer_id:x.freelancer_id,proposal_id:x.proposal_id,amount:x.amount,currency:x.currency,status:"awaiting_payment",payment_id:"",delivery_status:"not_submitted",delivery_notes:"",delivery_url:"",created_at:now_(),completed_at:"",platform_fee:0,freelancer_net:0};append_("Contracts",c);update_("Proposals","proposal_id",x.proposal_id,{status:"accepted"});update_("Projects","project_id",pr.project_id,{status:"awarded"});notify_(x.freelancer_id,"Proposal accepted","Your proposal was accepted. Work starts after the client funds the contract.");return {contract:c};}
function listContracts_(req){const u=auth_(req);return {contracts:all_("Contracts").filter(c=>c.client_id===u.user_id||c.freelancer_id===u.user_id).map(c=>Object.assign({},c,{project_title:(find_("Projects","project_id",c.project_id)||{}).title||"Project"}))};}
function deliverContract_(req,p){const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||c.freelancer_id!==u.user_id)throw new Error("Contract not found.");if(!["in_progress","revision_requested"].includes(c.status))throw new Error("Contract is not accepting delivery.");const notes=String(p.notes||"").trim(),url=String(p.file_url||"").trim();if(notes.length<10)throw new Error("Delivery notes must contain at least 10 characters.");if(url&&!/^https:\/\//i.test(url))throw new Error("Delivery link must use HTTPS.");append_("Deliveries",{delivery_id:uuid_(),contract_id:c.contract_id,freelancer_id:u.user_id,notes,file_url:url,status:"submitted",created_at:now_()});update_("Contracts","contract_id",c.contract_id,{delivery_status:"submitted",delivery_notes:notes,delivery_url:url});notify_(c.client_id,"Work delivered","Your freelancer submitted work for review.");return {success:true};}
function revisionContract_(req,p){const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||c.client_id!==u.user_id||c.delivery_status!=="submitted")throw new Error("No submitted delivery to revise.");const note=String(p.note||"").trim();if(note.length<10)throw new Error("Explain the requested changes.");update_("Contracts","contract_id",c.contract_id,{status:"revision_requested",delivery_status:"revision_requested",delivery_notes:note});notify_(c.freelancer_id,"Revision requested",note);return {success:true};}
function listMessages_(req,p){const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||![c.client_id,c.freelancer_id].includes(u.user_id))throw new Error("Contract not found.");return {messages:all_("Messages").filter(m=>m.contract_id===c.contract_id).slice(-150)};}
function sendMessage_(req,p){const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||![c.client_id,c.freelancer_id].includes(u.user_id))throw new Error("Contract not found.");const body=String(p.body||"").trim();if(!body||body.length>3000)throw new Error("Message must be 1–3000 characters.");const to=u.user_id===c.client_id?c.freelancer_id:c.client_id;append_("Messages",{message_id:uuid_(),contract_id:c.contract_id,sender_id:u.user_id,recipient_id:to,body,created_at:now_()});notify_(to,"New project message",body.slice(0,120));return {success:true};}
function createDispute_(req,p){const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||![c.client_id,c.freelancer_id].includes(u.user_id)||!["in_progress","revision_requested"].includes(c.status))throw new Error("Only an active funded contract can be disputed.");if(all_("Disputes").some(d=>d.contract_id===c.contract_id&&d.status==="open"))throw new Error("An open dispute already exists.");const details=String(p.details||"").trim();if(details.length<20)throw new Error("Provide at least 20 characters of dispute details.");append_("Disputes",{dispute_id:uuid_(),contract_id:c.contract_id,raised_by:u.user_id,reason:String(p.reason||"Other"),details,status:"open",resolution:"",created_at:now_(),resolved_at:""});update_("Contracts","contract_id",c.contract_id,{status:"disputed"});return {success:true};}
function createReview_(req,p){const u=auth_(req),c=find_("Contracts","contract_id",p.contract_id);if(!c||c.status!=="completed"||![c.client_id,c.freelancer_id].includes(u.user_id))throw new Error("Only participants can review a completed contract.");const key=u.user_id+"|"+c.contract_id;if(find_("Reviews","reviewer_id",key))throw new Error("You have already reviewed this contract.");append_("Reviews",{review_id:uuid_(),contract_id:c.contract_id,reviewer_id:key,reviewee_id:u.user_id===c.client_id?c.freelancer_id:c.client_id,rating:Math.max(1,Math.min(5,Number(p.rating)||5)),comment:String(p.comment||"").slice(0,1000),created_at:now_()});return {success:true};}
function listNotifications_(req){const u=auth_(req);return {notifications:all_("Notifications").filter(n=>n.user_id===u.user_id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,50)};}
function readNotification_(req,p){const u=auth_(req),n=find_("Notifications","notification_id",p.notification_id);if(!n||n.user_id!==u.user_id)throw new Error("Notification not found.");update_("Notifications","notification_id",n.notification_id,{read:true});return {success:true};}
function listWithdrawals_(req){const u=auth_(req);return {withdrawals:all_("Withdrawals").filter(w=>w.freelancer_id===u.user_id)};}
function adminWithdrawal_(req,p){const u=auth_(req);assertAdmin_(u);const w=find_("Withdrawals","withdrawal_id",p.withdrawal_id);if(!w)throw new Error("Withdrawal not found.");if(!["approved","rejected","processing","paid"].includes(p.status))throw new Error("Invalid status.");update_("Withdrawals","withdrawal_id",w.withdrawal_id,{status:p.status,admin_note:String(p.note||""),processed_at:["paid","rejected"].includes(p.status)?now_():""});notify_(w.freelancer_id,"Withdrawal update","Your request is now "+p.status+".");return {success:true};}
function adminDispute_(req,p){const u=auth_(req);assertAdmin_(u);const d=find_("Disputes","dispute_id",p.dispute_id);if(!d)throw new Error("Dispute not found.");const resolution=String(p.resolution||"").trim();if(resolution.length<10)throw new Error("Enter a resolution.");update_("Disputes","dispute_id",d.dispute_id,{status:"resolved",resolution,resolved_at:now_()});const c=find_("Contracts","contract_id",d.contract_id);if(c&&c.status==="disputed")update_("Contracts","contract_id",c.contract_id,{status:"in_progress"});return {success:true};}
function assertAdmin_(u){const list=(PropertiesService.getScriptProperties().getProperty("ADMIN_EMAILS")||"").toLowerCase().split(",").map(x=>x.trim());if(!list.includes(String(u.email).toLowerCase()))throw new Error("Administrator access required.");}

function mineProjects_(req){const u=auth_(req);if(u.role!=="client")throw new Error("Client account required.");return {projects:all_("Projects").filter(x=>x.client_id===u.user_id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))) };}
function closeProject_(req,p){const u=auth_(req),x=find_("Projects","project_id",p.project_id);if(!x||x.client_id!==u.user_id)throw new Error("Project not found.");if(x.status!=="open")throw new Error("Project is not open.");update_("Projects","project_id",x.project_id,{status:"closed"});return {success:true};}

function adminWithdrawals_(req){const u=auth_(req);assertAdmin_(u);return {withdrawals:all_("Withdrawals").filter(x=>x.status==="pending"||x.status==="approved"||x.status==="processing").reverse()};}
function adminDisputes_(req){const u=auth_(req);assertAdmin_(u);return {disputes:all_("Disputes").filter(x=>x.status==="open").reverse()};}
