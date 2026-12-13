const $=s=>document.querySelector(s);
let bills=[], appliances=[], usageChart=null,costChart=null,applianceChart=null,lastAnalysis=null;
const money=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n);
const num=n=>Number(n).toLocaleString("en-US",{maximumFractionDigits:2});
function parseCSV(text){const rows=[];let row=[],cell="",q=false;for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];if(c==='"'&&q&&n==='"'){cell+='"';i++;}else if(c==='"'){q=!q;}else if(c===","&&!q){row.push(cell.trim());cell="";}else if((c==="\n"||c==="\r")&&!q){if(c==="\r"&&n==="\n")i++;row.push(cell.trim());if(row.some(x=>x!==""))rows.push(row);row=[];cell="";}else cell+=c;}row.push(cell.trim());if(row.some(x=>x!==""))rows.push(row);if(rows.length<2)throw Error("CSV needs a header and at least one data row.");const headers=rows[0].map(h=>h.toLowerCase().replace(/[^a-z0-9]/g,""));return rows.slice(1).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??""])));}
function pick(o,names){for(const n of names){const k=n.toLowerCase().replace(/[^a-z0-9]/g,"");if(o[k]!==undefined&&o[k]!=="")return o[k];}return "";}
function dateDays(a,b){const x=new Date(a+"T12:00:00"),y=new Date(b+"T12:00:00");return Math.round((y-x)/86400000)+1;}
function parseBills(text) {
  return parseCSV(text).map((r, i) => {
    const start = pick(r, [
      "Period_Start", "Start_Date", "Billing_Start"
    ]);

    const end = pick(r, [
      "Period_End", "End_Date", "Billing_End"
    ]);

    const kwh = Number(pick(r, [
      "kWh", "Usage_kWh", "Electricity_kWh"
    ]));

    const rawCost = pick(r, [
      "Cost", "Bill_Cost", "Amount",
      "Total_Cost", "Total_Amount",
      "Bill_Amount", "Total_Bill",
      "Total_Amount_Due", "Amount_Due"
    ]);

    const cost = Number(
      String(rawCost).replace(/[$,\s]/g, "")
    );

    const days = Number(pick(r, [
      "Billing_Days", "Days"
    ])) || dateDays(start, end);

    if (
      !start || !end ||
      !Number.isFinite(kwh) ||
      !rawCost || !Number.isFinite(cost) ||
      !Number.isFinite(days) || days <= 0
    ) {
      throw Error(`Invalid dates, kWh, cost, or billing days on row ${i + 2}.`);
    }

    return {
      start, end, kwh, cost, days,
      daily: kwh / days,
      costDaily: cost / days,
      unit: cost / kwh,
      label: new Date(start + "T12:00:00")
        .toLocaleDateString("en-US", {
          month: "short",
          year: "2-digit"
        })
    };
  }).sort((a, b) => a.start.localeCompare(b.start));
}
function parseAppliances(text){return parseCSV(text).map((r,i)=>{const name=pick(r,["Appliance","Name"]),qty=Number(pick(r,["Quantity"]))||1,kwh=Number(pick(r,["Annual_Energy_kWh","Annual_kWh","kWh_Per_Year"]));if(!name||!Number.isFinite(kwh)||kwh<0)throw Error(`Missing appliance name or valid annual kWh on row ${i+2}.`);return{name,qty,kwh:kwh*qty,type:pick(r,["Data_Type","Source_Type"])||"Unspecified",model:pick(r,["Model","Model_Number"]),notes:pick(r,["Notes","Source","Details"])};});}
function setChart(old,canvas,type,data,options={}){if(old)old.destroy();return new Chart($(canvas),{type,data,options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,grid:{color:"#edf1ee"},ticks:{font:{size:10}}},x:{grid:{display:false},ticks:{font:{size:10}}}},...options}});}
function renderBills(){const total=bills.reduce((s,b)=>s+b.kwh,0),cost=bills.reduce((s,b)=>s+b.cost,0),days=bills.reduce((s,b)=>s+b.days,0);$("#totalKwh").textContent=num(total)+" kWh";$("#totalCost").textContent=money(cost);$("#avgDaily").textContent=days?num(total/days):"—";$("#unitPrice").textContent=total?money(cost/total):"—";$("#billStatus").textContent=`Loaded ${bills.length} actual billing periods. Daily kWh is normalized by each period's number of days.`;$("#billRows").innerHTML=bills.map(b=>`<tr><td>${b.start} – ${b.end}</td><td>${b.days}</td><td>${num(b.kwh)} kWh</td><td>${num(b.daily)} kWh</td><td>${money(b.cost)}</td><td>${money(b.unit)}</td></tr>`).join("");usageChart=setChart(usageChart,"#usageChart","line",{labels:bills.map(b=>b.label),datasets:[{data:bills.map(b=>+b.daily.toFixed(2)),borderColor:"#16805c",backgroundColor:"#dff4e9",fill:true,tension:.3,pointRadius:3}]});costChart=setChart(costChart,"#costChart","bar",{labels:bills.map(b=>b.label),datasets:[{data:bills.map(b=>+b.cost.toFixed(2)),backgroundColor:"#a8d8bf",borderRadius:5}]});lastAnalysis=null;$("#aiStatus").textContent="Bill data changed. Run the detector again to refresh results.";$("#aiResults").innerHTML='<article class="card empty-state"><div class="empty-icon">⌁</div><h3>Analysis needs refreshing</h3><p>Run the detector on the newly uploaded bill history.</p></article>';}
function renderAppliances(){const total=appliances.reduce((s,a)=>s+a.kwh,0);$("#applianceTotal").textContent=num(total)+" kWh";$("#applianceCount").textContent=appliances.length;$("#applianceStatus").textContent=`Loaded ${appliances.length} appliance entries. Annual kWh values are shown with their source type.`;$("#applianceRows").innerHTML=appliances.map(a=>`<tr><td>${esc(a.name)}</td><td>${a.qty}</td><td>${num(a.kwh)} kWh</td><td>${esc(a.type)}</td><td>${esc([a.model,a.notes].filter(Boolean).join(" · ")||"—")}</td></tr>`).join("");applianceChart=setChart(applianceChart,"#applianceChart","bar",{labels:appliances.map(a=>a.name),datasets:[{data:appliances.map(a=>+a.kwh.toFixed(1)),backgroundColor:"#a8d8bf",borderRadius:5}]},{indexAxis:"y",scales:{x:{beginAtZero:true,grid:{color:"#edf1ee"}},y:{grid:{display:false}}}});}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
// A compact Isolation Forest: random split trees isolate observations; shorter average path lengths indicate unusual records.
function isolationForest(data,nTrees=160,sampleSize=Math.min(16,data.length),maxDepth=Math.ceil(Math.log2(Math.min(16,data.length)))){const dims=data[0].length;function build(points,depth){if(depth>=maxDepth||points.length<=1)return{size:points.length};const valid=[];for(let d=0;d<dims;d++){const vals=points.map(p=>p[d]),lo=Math.min(...vals),hi=Math.max(...vals);if(hi>lo)valid.push({d,lo,hi});}if(!valid.length)return{size:points.length};const f=valid[Math.floor(Math.random()*valid.length)],split=f.lo+Math.random()*(f.hi-f.lo);const left=[],right=[];points.forEach(p=>(p[f.d]<split?left:right).push(p));if(!left.length||!right.length)return{size:points.length};return{d:f.d,split,left:build(left,depth+1),right:build(right,depth+1)};}function path(tree,p,depth=0){if(tree.size!==undefined)return depth+cFactor(tree.size);return path(p[tree.d]<tree.split?tree.left:tree.right,p,depth+1);}function cFactor(n){if(n<=1)return 0;if(n===2)return 1;const h=Math.log(n-1)+0.5772156649;return 2*h-2*(n-1)/n;}const trees=Array.from({length:nTrees},()=>{const sample=[...data].sort(()=>Math.random()-.5).slice(0,sampleSize);return build(sample,0);});const avg=data.map(p=>trees.reduce((s,t)=>s+path(t,p),0)/nTrees);const c=cFactor(sampleSize)||1;return avg.map(v=>Math.pow(2,-v/c));}
function analyze(){if(bills.length<8){$("#aiStatus").textContent=`Need at least 8 billing periods; currently ${bills.length}. Upload more monthly history.`;return;}const features=bills.map(b=>[b.daily,b.costDaily,b.unit]);const means=features[0].map((_,j)=>features.reduce((s,r)=>s+r[j],0)/features.length),stds=means.map((_,j)=>Math.sqrt(features.reduce((s,r)=>s+(r[j]-means[j])**2,0)/features.length)||1);const z=features.map(r=>r.map((v,j)=>(v-means[j])/stds[j]));const scores=isolationForest(z);const threshold=Math.max(.60,scores.slice().sort((a,b)=>a-b)[Math.floor(scores.length*.9)]);const results=bills.map((b,i)=>({...b,score:scores[i],flag:scores[i]>=threshold}));lastAnalysis=results;const flagged=results.filter(r=>r.flag);$("#aiStatus").textContent=`Local Isolation Forest completed: ${bills.length} billing periods analyzed, ${flagged.length} flagged for review. Scores are relative anomaly scores, not proof of waste.`;$("#aiResults").innerHTML=results.map(r=>`<article class="result-card ${r.flag?"flagged":"normal"}"><div class="flag">${r.flag?"⚠ UNUSUAL PATTERN":"✓ WITHIN USUAL RANGE"}</div><h3>${r.start} – ${r.end}</h3><div class="score">${num(r.daily)} <small>kWh/day</small></div><p>Bill: ${money(r.cost)} · Unit price: ${money(r.unit)}/kWh</p><p>Isolation Forest score: ${r.score.toFixed(3)} (higher means more unusual in this dataset).</p>${r.flag?`<p><b>Review:</b> Daily use or cost pattern differs from other uploaded periods. Check the bill days, thermostat settings, visitors, large appliance use, and rate changes.</p>`:""}</article>`).join("");makeRecommendations(flagged);document.querySelector('[data-tab="insights"]').scrollIntoView({behavior:"smooth",block:"start"});}
function makeRecommendations(flagged){const rec=[];if(flagged.length){const worst=[...flagged].sort((a,b)=>b.score-a.score)[0];rec.push(["Investigate the unusual billing period",`The period ${worst.start} to ${worst.end} was the most unusual in your history. Compare its daily kWh (${num(worst.daily)}) with nearby periods and check occupancy, thermostat settings, billing adjustments, and unusual appliance use. This is a lead to investigate, not a confirmed fault.`]);}else rec.push(["No strong anomaly flagged","The model did not identify a billing period above its current anomaly threshold. This does not prove that no energy waste exists."]);const high=appliances.filter(a=>a.kwh>0).sort((a,b)=>b.kwh-a.kwh);if(high.length){const a=high[0];rec.push(["Review the largest listed appliance estimate",`${a.name} has the largest listed annual estimate in your inventory (${num(a.kwh)} kWh/year for ${a.qty} unit(s); data type: ${a.type}). Check that its source and usage assumptions are accurate before treating it as a savings opportunity.`]);}const est=appliances.filter(a=>/estim|proxy|comparable/i.test(a.type));if(est.length)rec.push(["Improve estimate quality",`${est.length} appliance entries are estimates or comparable-model proxies. Replace them with manufacturer annual energy ratings or plug-meter measurements when possible. Keep proxy values clearly labeled.`]);if(bills.length>1){const first=bills[0],last=bills[bills.length-1],delta=(last.daily-first.daily)/first.daily*100;rec.push(["Compare daily usage over time",`Your first-to-latest daily usage changed by ${delta>=0?"+":""}${num(delta)}%. This comparison can reflect weather, household routines, or occupancy—not necessarily waste.`]);}$("#recommendations").innerHTML=rec.map((r,i)=>`<div class="recommendation"><b>${i+1}. ${r[0]}</b><p>${r[1]}</p></div>`).join("");}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab,.panel").forEach(x=>x.classList.remove("active"));b.classList.add("active");$("#"+b.dataset.tab).classList.add("active");}));
$("#billFile").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{bills=parseBills(await f.text());renderBills();}catch(err){$("#billStatus").textContent="Could not load CSV: "+err.message;}});
$("#applianceFile").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{appliances=parseAppliances(await f.text());renderAppliances();}catch(err){$("#applianceStatus").textContent="Could not load CSV: "+err.message;}});
$("#analyzeBtn").addEventListener("click",analyze);
