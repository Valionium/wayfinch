// The same source runs in the trip calculator and the classic planner. Keep the
// protected declarations verbatim (LC-FREEZE-01 compares function source).
// There is no DOM, storage, network, clock or implicit choice of bicycle here.
// Imports and browser storage are data, never executable markup or extra state.
// Rebuild the fields this app uses instead of copying an unknown object's keys.
function dataObject(v){
  if(!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
function dataNumber(v, min, max, fallback=null){
  if(typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v)) v = Number(v);
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
}

function packingCatalogue(){
const KIT = [
  // SLEEP
  { id:'quilt', name:'Sleeping quilt or bag', cat:'Sleep', L:5.0, kg:0.80, pref:['bar','seat','rack'], camp:true, on:true, tiers:[
      { label:'Synthetic, budget', L:11, kg:1.6 }, { label:'Down, mid', L:5, kg:0.8 }, { label:'Down, light', L:3.2, kg:0.5 }] },
  { id:'pad', rigid:28, strapOk:true, name:'Sleeping mat', cat:'Sleep', L:2.5, kg:0.50, pref:['strap','bar','fork','seat','rack'], camp:true, on:true, tiers:[
      { label:'Foam mat', L:9, kg:0.4, rigid:51 }, { label:'Inflatable, budget', L:4, kg:0.85, rigid:30 }, { label:'Inflatable, light', L:2, kg:0.4, rigid:25 }] },
  { id:'tent', rigid:40, strapOk:true, name:'Tent', cat:'Sleep', L:5.0, kg:1.30, pref:['bar','seat','rack'], camp:true, on:true, tiers:[
      { label:'Budget 2-person', L:9, kg:2.6, rigid:45 }, { label:'Mid 1-person', L:5, kg:1.3, rigid:40 }, { label:'Light 1-person', L:3, kg:0.9, rigid:35 }] },
  { id:'bivy', name:'Bivy bag or tarp', cat:'Sleep', L:2.5, kg:0.70, pref:['bar','seat','rack'], camp:true, on:false, tiers:[
      { label:'Tarp and pegs', L:2, kg:0.6 }, { label:'Bivy bag', L:2.5, kg:0.7 }] },
  { id:'liner', qtyable:true, name:'Sleeping bag liner', cat:'Sleep', L:1.0, kg:0.25, pref:['seat','bar','rack'], camp:true, on:false, warmth:0.4 },
  { id:'pillow', name:'Inflatable pillow', cat:'Sleep', L:0.6, kg:0.10, pref:['seat','bar','rack'], camp:true, on:false },

  // CLOTHING
  { id:'rain', name:'Rain jacket', cat:'Wear', L:1.2, kg:0.30, pref:['frame','fork','top','seat','bar','rack'], rainkit:true, on:true, tiers:[
      { label:'Budget shell', L:2, kg:0.45 }, { label:'Packable', L:1.2, kg:0.3 }, { label:'Ultralight', L:0.6, kg:0.15 }] },
  { id:'puffy', name:'Insulated jacket', cat:'Wear', L:2.0, kg:0.35, pref:['seat','bar','rack'], on:true, warmth:1, tiers:[
      { label:'Synthetic', L:3.5, kg:0.55 }, { label:'Down, mid', L:2, kg:0.35 }, { label:'Down, light', L:1.2, kg:0.24 }] },
  { id:'base1', qtyable:true, name:'Spare base layer', cat:'Wear', L:0.5, kg:0.15, pref:['seat','rack','bar'], on:true },
  { id:'base2', qtyable:true, name:'Second spare base layer', cat:'Wear', L:0.5, kg:0.15, pref:['seat','rack','bar'], on:false },
  { id:'bibs', qtyable:true, name:'Spare bib shorts', cat:'Wear', L:0.6, kg:0.20, pref:['seat','rack','bar'], on:true },
  { id:'socks', qtyable:true, name:'Spare socks ×2', cat:'Wear', L:0.3, kg:0.10, pref:['frame','fork','top','seat','rack'], rainkit:true, on:true },
  { id:'camp', qtyable:true, name:'Camp clothes', cat:'Wear', L:1.5, kg:0.45, pref:['seat','rack','bar'], camp:true, on:true },
  { id:'gloves', name:'Long gloves', cat:'Wear', L:0.3, kg:0.08, pref:['top','frame','fork','seat'], rainkit:true, on:false, warmth:0.3 },
  { id:'warmers', name:'Arm and leg warmers', cat:'Wear', L:0.5, kg:0.15, pref:['frame','top','fork','seat'], rainkit:true, on:false, warmth:0.4 },
  { id:'cap', name:'Cap or buff', cat:'Wear', L:0.15, kg:0.04, pref:['top','frame','fork','seat'], on:true, warmth:0.2 },
  { id:'shoes', qtyable:true, rigid:29, name:'Camp or spare shoes', cat:'Wear', L:3.5, kg:0.60, pref:['strap','rack','seat','bar'], on:false, strapOk:true },
  { id:'underwear', qtyable:true, name:'Spare underwear ×2', cat:'Wear', L:0.30, kg:0.10, pref:['seat','rack','bar'], on:true },
  { id:'rainpants', name:'Rain trousers', cat:'Wear', L:0.80, kg:0.25, pref:['frame','fork','seat','rack'], rainkit:true, on:false },
  { id:'nice', comfort:true, name:'One decent outfit for town', cat:'Wear', L:1.20, kg:0.40, pref:['seat','rack','bar'], on:false },
  { id:'shades', name:'Sunglasses', cat:'Wear', L:0.20, kg:0.04, pref:['top','frame','fork'], on:true, rigid:16 },
  { id:'shoecov', name:'Overshoes', cat:'Wear', L:0.5, kg:0.15, pref:['frame','fork','top','seat','rack'], rainkit:true, on:false, warmth:0.3 },

  // COOK + FOOD
  { id:'stove', rigid:12, heavy:true, name:'Stove and gas', cat:'Cook', L:1.5, kg:0.50, pref:['frame','fork','rack','seat'], camp:true, on:true, tiers:[
      { label:'Gas canister set', L:1.8, kg:0.55 }, { label:'Alcohol or mini', L:0.7, kg:0.22 }] },
  { id:'pot', rigid:16, name:'Pot and mug', cat:'Cook', L:1.0, kg:0.30, pref:['frame','fork','rack','seat'], camp:true, on:true },
  { id:'spork', name:'Spork', cat:'Cook', L:0.05, kg:0.02, pref:['frame','top','seat'], camp:true, on:true },
  { id:'food', name:'Food', cat:'Cook', L:1.2, kg:0.70, pref:['frame','rack','seat','bar','fork'], on:true, perDay:true, divisible:true },
  { id:'snacks', name:'Ride snacks', cat:'Cook', L:0.5, kg:0.30, pref:['top','frame','fork'], on:true },
  { id:'water', rigid:26, name:'Water beyond bottle cages', cat:'Cook', L:1.5, kg:1.50, pref:['fork','frame','rack'], on:false },

  // REPAIR
  { id:'tool', rigid:10, name:'Multitool', cat:'Repair', L:0.20, kg:0.15, pref:['frame','top','fork'], on:true },
  { id:'tubes', qtyable:true, name:'Spare tubes ×2', cat:'Repair', L:0.70, kg:0.35, pref:['frame','fork','top','seat','rack'], on:true },
  { id:'pump', rigid:25, name:'Hand pump', cat:'Repair', L:0.40, kg:0.15, pref:['frame','top','fork'], on:true },
  { id:'elecpump', rigid:18, name:'Electric mini pump', cat:'Repair', L:0.25, kg:0.20, pref:['top','frame','fork'], on:false },
  { id:'levers', rigid:14, name:'Tyre levers', cat:'Repair', L:0.10, kg:0.03, pref:['frame','top','fork'], on:true },
  { id:'link', name:'Chain quick link', cat:'Repair', L:0.02, kg:0.01, pref:['top','frame','fork'], on:false },
  { id:'chaintl', rigid:12, name:'Chain tool', cat:'Repair', L:0.10, kg:0.08, pref:['frame','top','fork'], on:false },
  { id:'hanger', name:'Spare derailleur hanger', cat:'Repair', L:0.05, kg:0.03, pref:['frame','top','fork'], on:false },
  { id:'patch', name:'Patch kit', cat:'Repair', L:0.10, kg:0.05, pref:['frame','top','fork'], on:true },
  { id:'plugs', name:'Tubeless plugs', cat:'Repair', L:0.10, kg:0.05, pref:['frame','top','fork'], on:false },
  { id:'boot', name:'Tyre boot', cat:'Repair', L:0.02, kg:0.01, pref:['frame','top','fork'], on:false },
  { id:'ties', name:'Zip ties and tape', cat:'Repair', L:0.10, kg:0.05, pref:['frame','seat','fork'], on:false },
  { id:'lock', rigid:25, name:'Bike lock', cat:'Repair', L:0.80, kg:0.90, pref:['frame','fork','rack','seat'], on:true },
  { id:'pads', name:'Spare brake pads', cat:'Repair', L:0.10, kg:0.05, pref:['frame','top','fork'], on:false },
  { id:'brakecable', name:'Spare brake cable', cat:'Repair', L:0.10, kg:0.05, pref:['frame','top','fork'], on:false },
  { id:'gearcable', name:'Spare gear cable', cat:'Repair', L:0.10, kg:0.05, pref:['frame','top','fork'], on:false },
  { id:'bolts', name:'Spare bolts and cable', cat:'Repair', L:0.10, kg:0.06, pref:['frame','top','fork'], on:false },
  { id:'spoke', rigid:28, name:'Spoke key and spare spokes', cat:'Repair', L:0.10, kg:0.05, pref:['frame','seat','rack'], on:false },
  { id:'lube', rigid:15, name:'Chain lube and rag', cat:'Repair', L:0.20, kg:0.12, pref:['frame','rack','seat'], on:false },

  // POWER
  { id:'bank', name:'Power bank', cat:'Power', L:0.40, kg:0.35, pref:['top','frame','fork'], on:true, tiers:[
      { label:'10 000 mAh', L:0.4, kg:0.35 }, { label:'20 000 mAh', L:0.7, kg:0.6 }] },
  { id:'shiftcharger', name:'Electronic shifting charger or spare battery', cat:'Power', L:0.10, kg:0.05, pref:['top','frame','fork'], on:false },
  { id:'phone', name:'Phone', cat:'Power', L:0.15, kg:0.20, pref:['top','frame'], on:true },
  { id:'buds', comfort:true, name:'Headphones', cat:'Power', L:0.15, kg:0.05, pref:['top','frame','seat'], on:false },
  { id:'cables', name:'Charger and cables', cat:'Power', L:0.30, kg:0.20, pref:['top','frame','seat'], on:true },
  { id:'headlamp', name:'Head torch', cat:'Power', L:0.15, kg:0.08, pref:['top','frame','seat'], on:false },

  // PERSONAL
  { id:'firstaid', name:'First aid kit', cat:'Person', L:0.50, kg:0.25, pref:['frame','fork','seat','rack'], on:true },
  { id:'wash', name:'Wash kit', cat:'Person', L:0.70, kg:0.30, pref:['seat','rack','frame'], on:true },
  { id:'towel', strapOk:true, name:'Travel towel', cat:'Person', L:0.50, kg:0.10, pref:['strap','seat','rack'], on:true },
  { id:'teeth', name:'Toothbrush and paste', cat:'Person', L:0.15, kg:0.08, pref:['seat','rack','frame'], on:true, rigid:19 },
  { id:'meds', name:'Personal medication', cat:'Person', L:0.20, kg:0.10, pref:['frame','top','seat'], on:false },
  { id:'repellent', name:'Insect repellent', cat:'Person', L:0.15, kg:0.10, pref:['frame','top','seat'], on:false },
  { id:'earplugs', comfort:true, name:'Earplugs and eye mask', cat:'Person', L:0.10, kg:0.03, pref:['top','seat','frame'], on:false },
  { id:'wipes', name:'Wet wipes and hand gel', cat:'Person', L:0.30, kg:0.25, pref:['frame','seat','rack'], on:true },
  { id:'detergent', name:'Travel detergent', cat:'Person', L:0.10, kg:0.10, pref:['seat','frame','rack'], on:false },
  { id:'blanket', name:'Emergency blanket', cat:'Person', L:0.10, kg:0.05, pref:['frame','top','seat'], on:false },
  { id:'sun', name:'Sunscreen', cat:'Person', L:0.20, kg:0.15, pref:['top','frame','fork'], on:false },
  { id:'chamois', name:'Chamois cream', cat:'Person', L:0.15, kg:0.12, pref:['seat','frame','rack'], on:false },
  { id:'docs', name:'ID, cards, insurance', cat:'Person', L:0.10, kg:0.08, pref:['top','frame','fork'], on:true },
  { id:'cash', name:'Cash', cat:'Person', L:0.05, kg:0.03, pref:['top','frame','fork'], on:false },
  { id:'book', qtyable:true,    comfort:true, name:'Book or e-reader',      cat:'Person', L:0.40, kg:0.30, pref:['seat','rack','bar'], on:false },
  { id:'coffee',  comfort:true, name:'Proper coffee kit',      cat:'Cook',   L:1.50, kg:0.50, pref:['frame','rack','seat'], camp:true, on:false, rigid:16 },
  { id:'mug',     comfort:true, name:'Insulated mug',          cat:'Cook',   L:0.60, kg:0.25, pref:['frame','fork','rack','seat'], on:false, rigid:15 },
  { id:'sandals', qtyable:true, comfort:true, name:'Camp sandals',           cat:'Wear',   L:2.00, kg:0.40, pref:['seat','rack','bar'], on:false, strapOk:true, rigid:28 },
  { id:'treat',   comfort:true, name:'Something for the evening', cat:'Cook', L:0.75, kg:0.80, pref:['fork','frame','rack','seat'], on:false, rigid:26 },
  { id:'drybags', name:'Dry bags or stuff sacks', cat:'Person', L:0.30, kg:0.15, pref:['seat','bar','rack'], on:false },
];
return KIT;
}

// The classic editor binds these read helpers to its live state. Preview and
// candidate searches bind them to private inputs with their own fit caches.
function createPlanner(S, sources, KIT = packingCatalogue()){
const { dayRideHours, tripClimate, bikeModule } = sources;
const POSITIONS = {
  top:   { zone:'centre', label:'Top tube bag',   short:'TOP', maxLen:20,  defL:1,  accessible:true,  takes:'opens one-handed, almost without stopping' },
  frame: { zone:'centre', label:'Frame bag',      short:'FRAME', maxLen:45,  defL:5,  accessible:true,  takes:'zips open at the roadside — dense things, low and central' },
  fork:  { zone:'front', label:'Fork cage',      short:'FORK', maxLen:30, defL:3,  accessible:true, pairable:true,
           takes:'one cage, one dry bag — unstrap and grab without disturbing anything else' },
  bar:   { zone:'front', label:'Handlebar roll', short:'BAR', maxLen:48,  defL:12, accessible:false, strappable:true, strapLabel:'Bungees across the front',
           strapNote:'shoes, a towel, a wet jacket — things that do not mind weather',
           takes:'sealed for the day — bulky, light, must stay dry' },
  seat:  { zone:'rear', label:'Seat pack',      short:'SEAT', maxLen:45, defL:14, accessible:true, growsLarge:true, takes:'packed once in the morning — soft, compressible, not needed until camp' },
  rack:  { zone:'rear', label:'Rear pannier',   short:'RACK', maxLen:40, defL:15, accessible:true, pairable:true, strappable:true, strapLabel:'Rack top deck',
           strapNote:'tent and sleeping mat live up here, panniers or not',
           takes:'volume without the puzzle, but you stop to open it' },
  pack:  { zone:'body', label:'Backpack',       short:'PACK', maxLen:50, defL:15, accessible:false, onBody:true, takes:'volume you already own — but it rides on your shoulders, not the bike' },
  bottle:  { zone:'centre', label:'Bottle cage — in frame',        short:'BTL', defL:0.75, accessible:true,  kind:'bottle', inTriangle:true,  takes:'water where you can reach it — but it eats into the frame bag' },
  bottleU: { zone:'centre', label:'Bottle cage — under down tube', short:'BTL', defL:0.5, accessible:false, kind:'bottle', inTriangle:false, takes:'500 ml maximum, or the cap catches the front wheel — but it costs you no frame bag at all' },
};

const POS_ORDER = ['top','frame','fork','bar','seat','rack','pack','bottle','bottleU'];

// things happy to ride outside in the weather
const STRAPPABLE = ['pad','tent','shoes','towel'];

// what always ends up strapped across a rack top when you are camping; the sleeping bag too (the owner's decision of 7 Nov 2026)
const DECK_CLAIMS = ['tent','pad','quilt'];

const isBottle = pos => POSITIONS[pos].kind === 'bottle';

const FIT_STYLES=['unknown','diamond-level','diamond-sloping','compact','trapeze','mixte','step-through','full-suspension'];

const FIT_SIZES=['XS','S','M','L','XL'];

// A decimal comma counts as a decimal point; anything else that is not a plain number is not a number.
function readDecimal(text){
  if(typeof text==='number')return Number.isFinite(text) ? text : null;
  const t=String(text??'').trim().replace(/\s+/g,'');
  if(/^\d+,\d+$/.test(t))return Number(t.replace(',','.'));
  return /^\d+(?:\.\d+)?$/.test(t) ? Number(t) : null;
}

const round1=n=>Math.round(n*10)/10;

function isTriangle(a,b,c){return a+b>c && a+c>b && b+c>a;}

function normaliseFitSize(v){
  if(!dataObject(v))return null;
  if(v.kind==='letter' && FIT_SIZES.includes(v.value))return {kind:'letter',value:v.value};
  if(v.kind==='cm'){const n=dataNumber(v.value,40,70);return n===null ? null : {kind:'cm',value:n};}
  if(v.kind==='in'){const n=dataNumber(v.value,12,23);return n===null ? null : {kind:'in',value:n};}
  return null;
}

function normaliseFit(value){
  if(!dataObject(value))return null;
  const yn=v=>v==='yes' || v==='no' ? v : 'unknown';
  const b=dataObject(value.bolts) ? value.bolts : {};
  const t=dataObject(value.triangleCm) ? value.triangleCm : null;
  let triangle=null;
  if(t){const top=dataNumber(t.top,15,90),seat=dataNumber(t.seat,15,90),down=dataNumber(t.down,15,90);
    if(top!==null && seat!==null && down!==null){const r=[round1(top),round1(seat),round1(down)];if(isTriangle(...r))triangle={top:r[0],seat:r[1],down:r[2]};}}
  const gap=dataNumber(value.seatGapCm,3,60),bar=dataNumber(value.barWidthCm,10,80);
  const fit={style:FIT_STYLES.includes(value.style) ? value.style : 'unknown',size:normaliseFitSize(value.size),
    bolts:{st:yn(b.st),dt:yn(b.dt),un:yn(b.un)},topTubeBag:yn(value.topTubeBag),triangleCm:triangle,
    seatGapCm:gap===null ? null : round1(gap),barWidthCm:bar===null ? null : round1(bar)};
  const empty=fit.style==='unknown' && !fit.size && fit.bolts.st==='unknown' && fit.bolts.dt==='unknown' && fit.bolts.un==='unknown' &&
    fit.topTubeBag==='unknown' && !fit.triangleCm && fit.seatGapCm===null && fit.barWidthCm===null;
  return empty ? null : fit;
}

// 54 cm gives M, 17 in gives M; a wheel size is not a frame size.
function sizeFromNumber(value,unit){
  const n=readDecimal(value);
  if(n===null)return {message:'Enter the number on the frame.'};
  const r=Math.round(n);
  if(unit==='in'){
    if(n>23)return {message:'That looks like a wheel size, not a frame size.'};
    if(n<12)return {message:'Frame sizes in inches run from 12 to 23.'};
    return {letter:r<=14 ? 'XS' : r<=16 ? 'S' : r<=18 ? 'M' : r<=20 ? 'L' : 'XL'};
  }
  if(n<40 || n>70)return {message:'Frame sizes in centimetres run from 40 to 70.'};
  return {letter:r<=49 ? 'XS' : r<=52 ? 'S' : r<=55 ? 'M' : r<=58 ? 'L' : 'XL'};
}

// Heron's formula x 5 cm (the width of a frame bag), rounded down to 0.1 L; inside length = top less 1.5 cm, whole cm down.
function triangleLitres(t){
  if(!dataObject(t))return null;
  const a=readDecimal(t.top),b=readDecimal(t.seat),c=readDecimal(t.down);
  if([a,b,c].some(x=>x===null || x<15 || x>90) || !isTriangle(a,b,c))return null;
  const s=(a+b+c)/2,area=Math.sqrt(s*(s-a)*(s-b)*(s-c));
  const down=x=>Math.floor(x*10+1e-9)/10,L=area*5/1000;
  return {full:down(L),three:down(L*0.75),half:down(L*0.5),insideCm:Math.floor(a-1.5+1e-9)};
}

function tripKitDefaults(nights=S.nights,sleep=S.sleep,bike=S.bikeProfile){
  const overnight=nights>0, camp=overnight && sleep!=='indoor';
  const selected=Object.fromEntries(KIT.filter(k=>!k.added).map(k=>[k.id,!!k.on && (!k.camp || camp)]));
  // These are starting choices. Every item remains available to select, and
  // deliberate choices are protected when the trip changes later.
  Object.assign(selected,{
    base1:overnight,bibs:nights>=2,socks:overnight,underwear:overnight,
    camp:camp && nights>=3,stove:camp && nights>=3,pot:camp && nights>=3,spork:camp && nights>=3,
    wash:camp && nights>=3,towel:camp && nights>=2,wipes:camp,
    teeth:overnight,cables:overnight,headlamp:camp,
    link:true,chaintl:true,hanger:nights>=3,boot:nights>=3,
    cash:nights>=2,pads:nights>=7,detergent:nights>=7,
  });
  // A saved profile refines only these starting choices. Unknown systems keep
  // the existing repair baseline; applyTripKitDefaults protects manual choices.
  const b=bike || {};
  selected.plugs=b.tyres==='tubeless';
  if(b.tyres==='other')selected.tubes=selected.patch=selected.levers=selected.boot=false;
  selected.brakecable=nights>=3 && b.brakes==='cable-disc';
  selected.gearcable=nights>=3 && b.shifting==='cable';
  selected.shiftcharger=overnight && b.shifting==='electronic';
  if(b.drive==='belt')selected.link=selected.chaintl=selected.lube=false;
  if(b.drive==='belt' || b.drive==='chain-hub')selected.hanger=false;
  if(!overnight && S.gpx && S.gpx.copilotRoute)Object.assign(selected,dayRideKit());
  return selected;
}

/* The warm layers of a day ride (0 nights) go by the day, not the night (owner, 9 Nov 2026: "Yes, by day temp"). The riding hours run
   from the morning into the afternoon, so their temperature is taken halfway between the cold end of the night's low (the packing
   guide's own cold figure) and the usual high of the day, from the same climate figures (tripClimate). A night or more keeps the
   cold-night rule. Without a day figure, the night's. */
function dayRideTemp(c){
  if(!c || c.nightCold == null) return null;
  return c.dayMean == null ? c.nightCold : Math.round((c.nightCold + c.dayMean) / 2);
}

/* On a day ride the insulated jacket is worn, not packed (owner, 9 Nov 2026: "Worn, one spare tube"), and only when the riding hours
   are below 8 °C (owner, 9 Nov 2026: "Below 8 °C"); from 8 °C it is neither worn nor packed, the day kit's rain jacket being the light
   layer. It is in no bag and adds no litres; the small view says "Wear: insulated jacket." A night or more packs it as before. */
const DAY_JACKET_BELOW=8;

// A day ride's one spare tube (same ruling): the frozen KIT item is "Spare tubes ×2", so the day kit sizes it as one, half its litres
// and weight, through the planner's own size of an item (S.custom), unless the rider set a size of their own.
const DAY_TUBE={L:0.35,kg:0.18,rigid:0};

const isDayTube=c => !!c && c.L === DAY_TUBE.L && c.kg === DAY_TUBE.kg && (c.rigid || 0) === 0;

function oneSpareTube(){ if(S.nights === 0 && S.kit.tubes && !S.custom.tubes && qtyOf(kitById('tubes')) === 1) S.custom.tubes={...DAY_TUBE}; }

/* Water without bottle cages (owner: "at least water"): when the plan will have no bottle, neither its own nor the cages the day ride's
   proposal adds on the bike's in-frame mounts (proposedTripBags), the day's water goes in a bag, placed by the frozen selection. */
function dayRideNeedsBagWater(){
  if(liveBottles().length) return false;
  const fit=bikeFit(S.bikeProfile);
  return !!gearBags().length || !['st','dt'].some(sl => fit.cages[sl]);
}

function dayRideKit(){
  const c=tripClimate(),known=c.nightCold!=null,hours=dayRideHours(),warm=dayRideTemp(c);
  const sunny=daySunny();
  // no first aid kit on a short ride (owner, 10 Nov 2026: "No first aid kit for short ride"): the day of the steady pace's half day or
  // less, the same short day that needs no meals (shortDayRide)
  // and on a short ride the sunscreen is put on before leaving and the long gloves are worn, not packed (owner, 10 Nov 2026; both said:
  // shortDayPutOn)
  const short=hours <= PACE.steady.hours;
  return {docs:true,cash:true,phone:true,snacks:true,firstaid:!short,rain:true,lock:false,
    food:hours > PACE.steady.hours,bank:hours > PACE.sporting.hours,
    puffy:false,gloves:known && warm < 5 && !short,   // the jacket worn, not packed (dayRideWearsJacket)
    rainpants:known && c.wetChance > 33,water:dayRideNeedsBagWater(),
    shades:sunny,sun:sunny && !short};
}

function applyTripKitDefaults(){
  const defaults=tripKitDefaults();
  S.kitTouched=S.kitTouched || {};
  for(const [id,selected] of Object.entries(defaults))if(!S.kitTouched[id])S.kit[id]=selected && !bikeRepairAlternative(id);
  // A real library or group measurement can coincide with the one-tube day estimate.
  if(S.nights > 0 && !S.measuredTubes && isDayTube(S.custom.tubes)) delete S.custom.tubes;
}

function bikeRepairAlternative(id){
  if(!['brakecable','gearcable','shiftcharger'].includes(id))return null;
  const name=kitById(id)?.name.trim().toLowerCase();
  return KIT.find(k=>k.added && k.name.trim().toLowerCase()===name && S.kit[k.id]) || null;
}

const camping = () => S.nights > 0 && S.sleep !== 'indoor';

// things whose whole value is being reachable without stopping (design 5): the rain kit first
const MUST_REACH = ['rain','rainpants','shoecov','gloves','warmers','socks',
                    'pump','levers','tool','plugs','link','snacks','docs','sun','bank'];

// the non-negotiables — these get space before anything comfortable does
const TIER_1 = ['tool','tubes','pump','levers','link','chaintl','hanger','patch','plugs','boot',
                'headlamp','docs','cash','firstaid','rain','bank'];

function baseL(k){ return S.custom[k.id] ? S.custom[k.id].L : k.L; }

function baseKg(k){ return S.custom[k.id] ? S.custom[k.id].kg : k.kg; }

// how long the item is at its most stubborn, in cm. Known per item, never asked for.

function kitById(id){ return KIT.find(k => k.id === id); }

function rigidOf(k){
  const c = S.custom[k.id];
  return (c && c.rigid !== undefined) ? c.rigid : (k.rigid || 0);
}

function bagMaxLength(b){
  if(typeof b === 'string') return POSITIONS[b]?.maxLen || 0;
  return Number.isFinite(b.longestCm) && b.longestCm >= 1 && b.longestCm <= 200
    ? b.longestCm : bagSpec(b).insideCm || POSITIONS[b.pos]?.maxLen || 0;
}

function fitsLength(k, bag){
  const r = rigidOf(k), m = bagMaxLength(bag);
  return !r || !m || r <= m;
}

// Food is capped at two days on purpose. Beyond that you are resupplying, not
// carrying — and a bag full of day-six dinners is the single biggest thing that
// made earlier versions of this check absurd.
const FOOD_CAP = 2;

// 1 = just the first day, 2 = a couple of days, 'all' = carry the lot

function foodDays(){
  const days = Math.max(1, S.nights + 1);
  if(S.foodMode === 'all') return days;
  return Math.min(S.foodMode === 1 ? 1 : FOOD_CAP, days);
}

function qtyOf(k){ return Math.max(1, S.qty[k.id] || 1); }

function itemL(k){ return +(baseL(k) * (k.perDay ? foodDays() : qtyOf(k))).toFixed(2); }

function itemKg(k){ return +(baseKg(k) * (k.perDay ? foodDays() : qtyOf(k))).toFixed(2); }

// Lightweight is not just a bag choice — it is a kit choice. Anything flagged
// comfort, plus a short list of genuine luxuries, comes off the bike. Nothing
// in TIER_1 is ever touched, so the check never contradicts itself.
const LIGHT_DROP = ['towel','pillow','chamois','liner','base2','camp'];

function lightDropped(k){
  return S.mode === 'light' && !TIER_1.includes(k.id) && !(S.carried && S.carried[k.id]) && (k.comfort || LIGHT_DROP.includes(k.id));
}

const POCKETS=[{id:'bib',L:0.5,itemL:0.2,label:'Bib shorts pockets',name:'bib shorts pocket'},{id:'jersey',L:2.1,itemL:0.6,label:'Jersey pockets',name:'jersey pockets',kinds:{rain:1.2}}];

const POCKET_KG=0.35;

const POCKET_ITEMS=['phone','snacks','rain','pump','warmers','gloves','docs','cash','cap','shades'];

// things that go only in some pockets, and where they go when those have no room (they are carried, never in a bag)
const POCKET_ONLY={shades:'jersey'},POCKET_ELSE={shades:'helmet'};

function pocketsCounted(){ return !!S.pockets && S.nights === 0 && afternoonRide(); }

// {kit id: 'jersey' | 'bib' | 'helmet'} for what rides in a pocket (or on the helmet) now
function pocketPlaces(){
  const out={};
  if(!S.pockets || !pocketsCounted()) return out;
  const room=Object.fromEntries(POCKETS.map(p => [p.id,S.pockets[p.id] ? p.L : 0]));
  for(const id of POCKET_ITEMS){
    const k=kitById(id);
    if(!k || !S.kit[id] || (k.camp && !camping()) || lightDropped(k) || itemKg(k) > POCKET_KG + 1e-9) continue;
    const L=itemL(k),p=POCKETS.find(p => (!POCKET_ONLY[id] || POCKET_ONLY[id] === p.id) && L <= ((p.kinds && p.kinds[id]) || p.itemL) + 1e-9 && L <= room[p.id] + 1e-9);
    if(p){ out[id]=p.id; room[p.id]=+(room[p.id]-L).toFixed(2); }
    else if(POCKET_ELSE[id]) out[id]=POCKET_ELSE[id];
  }
  return out;
}

function activeKit(){ const inPocket=pocketPlaces(); return KIT.filter(k => S.kit[k.id] && (!k.camp || camping()) && !lightDropped(k) && !inPocket[k.id]); }

function kitL(){ const c = deckedIds(); return +activeKit().filter(k=>!c.includes(k.id)).reduce((s,k)=>s+itemL(k),0).toFixed(2); }

function kitKg(){ return +activeKit().reduce((s,k)=>s+itemKg(k),0).toFixed(1); }

function gearBags(){ return S.bags.filter(b => !isBottle(b.pos)); }

function bottles(){ return S.bags.filter(b => isBottle(b.pos)); }

// Cages inside the main triangle that the bike really has.
function inTriangleCount(){ return bottles().filter(b => b.pos === 'bottle' && bagSpec(b).usable).length; }

// Bottles the bike can really carry: water, weight and the cage rule count only these.
function liveBottles(){ return bottles().filter(b => bagSpec(b).usable); }

// Three shapes, set by how many cages are inside the triangle. The shapes' litres come from the bike's frame (bikeFit).
const FRAME_PRESETS = [
  { L:6.0, label:'full triangle',  pts:'132,57 184,50 147,97',        box:{x:132,y:50,w:52,h:47} },
  { L:4.5, label:'three-quarter',  pts:'132,57 184,50 164,75 139,75', box:{x:132,y:50,w:52,h:25} },
  { L:3.0, label:'half frame',     pts:'132,57 184,50 171,66 136,66', box:{x:132,y:50,w:52,h:16} },
];

const FRAME_ESTIMATE = {
  diamond: { XS:[3.5,2.5,1.3], S:[4.5,3,1.8], M:[6,4.5,3], L:[7,5.5,4], XL:[8.5,6.5,5], none:[6,4.5,3] },
  compact: { XS:[3.5,2.5,1.3], S:[3.5,2.5,1.3], M:[4.5,3,1.8], L:[6,4.5,3], XL:[7,5.5,4], none:[4.5,3,1.8] }
};

const NO_MOUNT = 'No mount on this bike', NO_ROOM = 'No room beside two bottles on this frame';

let FIT_MEMO = { key:null, value:null };

function fitSizeLetter(fit){
  const z = fit && fit.size; if(!z) return null;
  return z.kind === 'letter' ? z.value : sizeFromNumber(z.value, z.kind).letter || null;
}

function bikeFit(bike){
  const fit = normaliseFit(bike && bike.fit), key = JSON.stringify(fit);
  if(FIT_MEMO.key === key) return FIT_MEMO.value;
  const f = fit || { style:'unknown', size:null, bolts:{ st:'unknown', dt:'unknown', un:'unknown' }, topTubeBag:'unknown', triangleCm:null, seatGapCm:null, barWidthCm:null };
  const style = f.style, size = fitSizeLetter(f);
  const family = style === 'unknown' || style.startsWith('diamond') ? 'diamond' : style;
  const tri = !!f.triangleCm && (family === 'diamond' || family === 'compact');
  const today = style === 'unknown' && !size && !tri;
  const def = style === 'unknown' ? { st:true, dt:true, un:true }
    : family === 'diamond' || family === 'compact' ? { st:size !== 'XS', dt:true, un:false }
    : family === 'full-suspension' || family === 'trapeze' || family === 'mixte' ? { st:false, dt:true, un:false }
    : { st:false, dt:false, un:false };
  const cages = {}, cageAssumed = {}, cageSource = {};
  ['st','dt','un'].forEach(k => {
    const a = f.bolts[k];
    cages[k] = a === 'yes' ? true : a === 'no' ? false : def[k];
    cageAssumed[k] = a === 'unknown' && style !== 'unknown';
    cageSource[k] = a !== 'unknown' ? 'rider' : style === 'unknown' ? 'today' : 'estimate';
  });
  const noTop = style === 'step-through' || family === 'trapeze' || family === 'mixte';
  const topOk = style === 'step-through' ? false : f.topTubeBag === 'yes' ? true : f.topTubeBag === 'no' ? false : !noTop;
  const topMounts = { front:topOk, rear:topOk };
  const topAssumed = f.topTubeBag === 'unknown' && noTop && style !== 'step-through';
  const frameBag = { shapes:[], none:null, cageLimit:2 };
  const inside = size === 'XS' ? 43 : 45;
  if(style === 'step-through') frameBag.none = NO_MOUNT;
  else if(tri){
    const t = triangleLitres(f.triangleCm);
    frameBag.shapes = [{ shape:0, L:t.full, insideCm:t.insideCm, source:'measured' }, { shape:1, L:t.three, insideCm:t.insideCm, source:'measured' },
      { shape:2, L:t.half, insideCm:t.insideCm, source:'measured' }];
  } else if(today){
    frameBag.shapes = [6, 4.5, 3].map((L, i) => ({ shape:i, L, insideCm:45, source:'today' }));
  } else if(family === 'diamond' || family === 'compact'){
    const row = FRAME_ESTIMATE[family][size || 'none'];
    frameBag.shapes = row.map((L, i) => ({ shape:i, L, insideCm:inside, source:'estimate' }));
    if(size === 'XS') frameBag.cageLimit = 1;
  } else if(family === 'full-suspension'){
    frameBag.shapes = [{ shape:2, L:size === 'XS' || size === 'S' ? 1.5 : 2.5, insideCm:inside, source:'estimate' }];
    frameBag.cageLimit = 1;
  } else {
    frameBag.shapes = [{ shape:2, L:1.5, insideCm:20, source:'estimate' }];
    frameBag.cageLimit = 1;
  }
  const bar = f.barWidthCm;
  const barRollCm = bar !== null ? { value:Math.min(POSITIONS.bar.maxLen, bar), source:'rider' } : { value:POSITIONS.bar.maxLen, source:'today' };
  const value = { style, size, cages, cageAssumed, cageSource, topMounts, topAssumed, frameBag, barRollCm, seatGapCm:f.seatGapCm, barWidthCm:bar,
    wedge:frameBag.shapes.length === 1 && (family === 'trapeze' || family === 'mixte'),
    bottleDefaultL:style === 'full-suspension' && (size === 'XS' || size === 'S') ? 0.45 : null, details:!today };
  FIT_MEMO = { key, value };
  return value;
}

function frameShapeEntry(idx, fit = bikeFit(S.bikeProfile)){
  const list = fit.frameBag.shapes;
  return list.find(e => e.shape >= idx) || list[list.length - 1] || null;
}

function frameShapeL(idx){ const e = frameShapeEntry(idx); return e ? e.L : FRAME_PRESETS[idx].L; }

// Seat pack against Apidura's Expedition figures (report only): 18 cm up to 9 L, 20 cm above.
function seatPackBand(gapCm, L){
  if(gapCm === null || gapCm === undefined) return null;
  const spare = gapCm - (L <= 9 ? 18 : 20);
  return spare >= 2 ? 'likely' : spare >= 0 ? 'tight' : 'unlikely';
}

function bagSpec(b, bike = S.bikeProfile){
  const fit = bikeFit(bike), pos = b.pos, L = +b.L || 0;
  const r = { usable:true, reason:null, assumed:false, L, usableL:0, insideCm:POSITIONS[pos]?.maxLen || null, source:'rider', note:null };
  const no = (reason, assumed) => { r.usable = false; r.reason = reason; r.assumed = !!assumed; };
  if(isBottle(pos)){
    r.insideCm = null;
    if(b.slot && fit.cages[b.slot] === false) no(NO_MOUNT, fit.cageAssumed[b.slot]);
    const big = pos === 'bottleU' ? L > 0.5 : fit.bottleDefaultL !== null && L > fit.bottleDefaultL;
    if(r.usable && big) r.note = pos === 'bottleU' ? 'A bottle over 0.5 L may catch the front wheel under the down tube. Check that it fits.'
      : 'A bottle over 0.45 L is large for this small full-suspension frame. Check that it fits.';
  } else if(pos === 'top'){
    if(b.slot && !fit.topMounts[b.slot]) no(NO_MOUNT, fit.topAssumed);
  } else if(pos === 'frame'){
    if(fit.frameBag.none) no(fit.frameBag.none, false);
    else {
      const cages = inTriangleCount(), idx = frameShapeIdx(b), e = frameShapeEntry(idx, fit);
      if(e){ r.insideCm = e.insideCm; r.source = e.source; }
      if(b.userL){
        r.source = 'rider';
        const floor = frameShapeEntry(minShapeIdx(), fit);
        if(cages > 0 && floor && L > floor.L + 0.001)
          r.note = `You entered ${L} L next to ${cages === 1 ? 'one cage' : cages + ' cages'}. Check that the bag and ${cages === 1 ? 'the bottle fit' : 'both bottles fit'} together; side-entry cages help.`;
      } else if(cages > fit.frameBag.cageLimit) no(NO_ROOM, false);
      else if(fit.details && e) r.L = e.L;
    }
  } else if(pos === 'bar'){
    r.insideCm = fit.barRollCm.value;
    if(fit.barWidthCm !== null && b.longestCm > fit.barWidthCm)
      r.note = `Your roll is ${b.longestCm} cm long; you measured ${fit.barWidthCm} cm of usable width. Check that it fits.`;
  } else if(pos === 'seat'){
    const band = seatPackBand(fit.seatGapCm, L);
    if(band) r.band = band;
    else if(fit.size === 'XS' || fit.size === 'S') r.note = 'Small frames can leave little room between saddle and rear tyre. Check the clearance your seat pack needs.';
  }
  if(!r.usable) r.L = 0;
  r.usableL = r.usable ? +(r.L * packEff()).toFixed(2) : 0;
  return r;
}

function minShapeIdx(){
  const first = bikeFit(S.bikeProfile).frameBag.shapes[0];
  return Math.max(Math.min(2, inTriangleCount()), first ? first.shape : 0);
}

function frameShapeIdx(b){
  const min = minShapeIdx();
  if(b && b.shape !== undefined) return Math.max(b.shape, min);   // never below the floor
  return min;
}

// A stated litre figure is a bounding volume. Real objects are awkward, seams
// eat space and roll-tops lose the last few centimetres. Nothing packs to 100%.
const PACK_EFF = 0.88;

function countOf(b){ return b.pair && POSITIONS[b.pos].pairable ? 2 : 1; }

function ratedL(b){
  if(isBottle(b.pos)) return 0;
  return Math.max(0, +bagSpec(b).L.toFixed(2));
}

// usable litres of ONE of them — a pair of 3 L cages is two 3 L bags, not one 6 L bag

// A local trial or an imported setting can override the default. Reports alone never do.
function packEff(){ return S.packEff || PACK_EFF; }

function usableL(b){ return +(ratedL(b) * besideShare(b) * packEff()).toFixed(2); }

// The frame bag counts only what fits beside the plan's bottles in the triangle (the owner's ruling of 14 Nov 2026, "Yes, count what fits"):
// the rig draws it cut there (bike.js, BK-FRAME-BESIDE), so its usable litres take the share of its shape that drawing keeps (frameKept),
// at every step, as the rig draws it once the bags are known (LC-FRAME-FITS). A figure the rider typed is their own bag's, counted as typed;
// without bike.js nothing is drawn cut, so nothing is counted cut. Kept per bike and bags: the plan asks for every unit it weighs.
let BESIDE_MEMO = { bike:undefined, key:null, kept:null };

function besideShare(b){
  if(b.pos !== 'frame' || b.userL) return 1;
  const B = bikeModule(); if(!B || !B.frameKept) return 1;
  const key = JSON.stringify([S.bags.map(x => [x.pos, x.slot, x.L, x.pair]), S.decks]);
  if(BESIDE_MEMO.bike !== S.bikeProfile || BESIDE_MEMO.key !== key){
    const view = planBagView(true), fit = bikeFit(S.bikeProfile);
    const spec = { ...B.resolveBikeSpec(B.normaliseBike(S.bikeProfile), view),
      mounts:{ st:!!fit.cages.st, dt:!!fit.cages.dt, un:!!fit.cages.un, top:!!(fit.topMounts.front || fit.topMounts.rear), frame:!fit.frameBag.none } };
    BESIDE_MEMO = { bike:S.bikeProfile, key, kept:view.bottles.some(x => x.slot !== 'un') ? B.frameKept(spec) : null };
  }
  return BESIDE_MEMO.kept ? BESIDE_MEMO.kept[frameShapeIdx(b)] ?? 1 : 1;
}

function ratedTotal(){ return +gearBags().reduce((s,b)=>s+ratedL(b)*countOf(b),0).toFixed(1); }

// each entry becomes one physical slot per bag

function physical(b){
  return Array.from({length:countOf(b)}, (_,i) => ({ ...b, idx:i, key:b.uid+'-'+i }));
}

// The bar deck is bungees on a bar roll, so it needs one. A rack top deck
// stands on its own — plenty of people run a rack with nothing hanging off it.

function hasBarRoll(){ return S.bags.some(b => b.pos === 'bar'); }

function hasDeck(pos){
  if(pos === 'bar') return S.decks.bar && hasBarRoll();
  return !!S.decks.rack;
}

// a rack top always ends up carrying the tent, the mat and the sleeping bag (DECK_CLAIMS): all of them, the deck has no limit

function deckClaims(){
  if(!hasDeck('rack') || !camping()) return [];
  return KIT.filter(k => DECK_CLAIMS.includes(k.id) && S.kit[k.id] && (!k.camp || camping()) && itemL(k) > 0.05);
}

function deckedIds(){ return deckClaims().map(k => k.id); }

function waterL(){ return +liveBottles().reduce((s,b)=>s+(+b.L||0),0).toFixed(2); }

// The fixed unit order of design 6.1: position, then mount (front before rear), then half.
function unitCompare(a, b){
  return POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos) || (a.slot === 'rear') - (b.slot === 'rear')
    || (a.idx || 0) - (b.idx || 0) || a.uid - b.uid;
}

function unitOrder(units){ return units.slice().sort(unitCompare); }

function usableUnits(){ return gearBags().filter(b => usableL(b) > 0.05).flatMap(physical); }

const isMustReach = k => MUST_REACH.includes(k.id);

// Rain kit may be in any bag but the handlebar roll; everything else needs a bag that opens at the roadside.
const reachableFor = (k, pos) => k.rainkit ? pos !== 'bar' : !!POSITIONS[pos].accessible;

// For growing a plan and pruning it the seat pack still counts among the sealed bike units, largest first.
const growsSmall = u => !!POSITIONS[u.pos].accessible && !POSITIONS[u.pos].onBody && !POSITIONS[u.pos].growsLarge && u.pos !== 'rack';

// Weight in a seat pack wobbles and is hard on the saddle (19 item 16). Per piece, from the current size and weight.
function isHeavy(k){
  if(k.heavy) return true;
  const pieces = qtyOf(k), kg = itemKg(k) / pieces, L = itemL(k) / pieces;
  return kg >= 0.3 && (L <= 0 || kg / L >= 0.7);
}

// The seat pack and then the handlebar roll are the power bank's last resort (19 item 16).
const BANK_BAGS = ['top','frame','fork','rack','pack','seat','bar'];

const growsSealed = u => !growsSmall(u) && u.pos !== 'rack' && !POSITIONS[u.pos].onBody;

function packingGroup(k){
  if(k.id === 'snacks') return 0;      // the one thing a rider wants while still riding
  if(k.id === 'bank') return 0.5;      // it can go in few bags, so it claims its room early
  if(isMustReach(k)) return k.rainkit ? 1 : 2;
  return TIER_1.includes(k.id) ? 3 : (k.cat === 'Sleep' && camping()) ? 4 : (k.warmth ? 5 : 6);
}

// Solid items in packing order. Inside a group: fewer preferred positions on hand first, then
// larger first, except that small must-reach items go first so that more of them fit the reachable bags.
function packingOrder(items, units = usableUnits()){
  const have = pos => units.some(u => u.pos === pos);
  const kitIndex = k => KIT.findIndex(x => x.id === k.id);
  return items.filter(k => !k.divisible).sort((a,b) => {
    const group = packingGroup(a);
    if(group !== packingGroup(b)) return group - packingGroup(b);
    const av = a.pref.filter(have).length, bv = b.pref.filter(have).length;
    if(av !== bv) return av - bv;
    return (group === 2 ? itemL(a) - itemL(b) : itemL(b) - itemL(a)) || kitIndex(a) - kitIndex(b);
  });
}

// The unit one piece goes to, or null. A must-reach piece tries everything that opens at the
// roadside first; the 'strap' preference matches no unit; the backpack is always last.
function placePiece(piece, units, pairEmptier = false){
  const fitting = units.filter(s => s.left + 1e-9 >= piece.vol && fitsLength(piece, s));
  // A heavy piece takes the seat pack only when no other bike or pannier unit can take it.
  const open = !piece.divisible && isHeavy(piece) && fitting.some(s => s.pos !== 'seat' && !POSITIONS[s.pos].onBody)
    ? fitting.filter(s => s.pos !== 'seat') : fitting;
  const tightest = list => list.slice().sort((a,b) => a.left - b.left || unitCompare(a,b))[0] || null;
  // In a kept plan a piece goes to the less full half of a pair (lighter on ties), so nothing has to move.
  const pick = list => pairEmptier && list.length === 2 && list[0].uid === list[1].uid
    ? list.slice().sort((a,b) => fillOf(a) - fillOf(b) || weightIn(a) - weightIn(b) || unitCompare(a,b))[0] : tightest(list);
  const atPreferred = keep => {
    for(const pos of piece.pref){ const s = pick(open.filter(u => u.pos === pos && keep(u))); if(s) return s; }
    return null;
  };
  const reachable = u => !!POSITIONS[u.pos].accessible, onBack = u => !!POSITIONS[u.pos].onBody;
  if(piece.id === 'bank'){
    for(const pos of BANK_BAGS){ const s = pick(fitting.filter(u => u.pos === pos)); if(s) return s; }
    return null;
  }
  if(piece.rainkit){
    const main = u => ['frame','fork','seat','rack'].includes(u.pos), at = pos => tightest(open.filter(u => u.pos === pos));
    return atPreferred(main) || tightest(open.filter(main)) || at('top') || tightest(open.filter(onBack)) || at('bar');
  }
  if(piece.id === 'snacks' && open.some(u => u.pos === 'top')) return tightest(open.filter(u => u.pos === 'top'));
  return (isMustReach(piece) && (atPreferred(reachable) || tightest(open.filter(reachable))))
    || atPreferred(() => true) || tightest(open.filter(u => !onBack(u))) || tightest(open.filter(onBack));
}

const fillOf = s => s.cap > 0 ? (s.cap - s.left) / s.cap : 1;

const openSlot = u => ({ ...u, left:usableL(u), cap:usableL(u), items:[] });

// Quantity means separate whole pieces, not one object the size of all of
// them together. Round their cumulative volume so every centilitre is kept.
function pieceVols(k){
  const count = qtyOf(k), cents = Math.round(itemL(k)*100);
  return Array.from({length:count}, (_,i) => (Math.round(cents*(i+1)/count) - Math.round(cents*i/count))/100);
}

const longerThanAny = (k, units) => rigidOf(k) > 0 && !units.some(u => fitsLength(k, u));

// Food (divisible items) fills whatever gaps are left. bring, when given, brings in another unit for a remainder.
function fillFood(kit, slots, spill, tooLong, bring){
  kit.filter(k => k.divisible).forEach(k => {
    let rest = Math.round(itemL(k)*100);
    const byPos = pos => slots.filter(s => s.pos === pos).sort((a,b) => a.left - b.left || unitCompare(a,b));
    const rank2 = s => POSITIONS[s.pos].onBody ? 1 : 0;
    const order = [...k.pref.flatMap(byPos), ...slots].filter((s,i,a) => a.indexOf(s) === i)
      .sort((a,b) => rank2(a) - rank2(b));
    // Food of 0 L takes no room, but its weight has to be somewhere.
    if(!rest){
      const home = order.find(s => fitsLength(k, s));
      if(home && itemKg(k) > 0) home.items.push({ ...k, vol:0, part:true });
      return;
    }
    const pour = list => list.forEach(s => {
      if(!rest || !fitsLength(k,s)) return;
      // round the share DOWN to two places, then subtract exactly that, or the
      // recorded volume drifts above what the bag actually holds
      const take = Math.min(Math.round(s.left*100),rest);
      if(take > 0){
        s.items.push({...k, vol:take/100, part:true});
        s.left = (Math.round(s.left*100)-take)/100;
        rest -= take;
      }
    });
    pour(order);
    while(rest > 0 && bring){ const s = bring(k, 0.01); if(!s) break; pour([s]); }
    if(rest > 0) spill.push({...k, vol:rest/100,part:true,tooLong:tooLong(k)});
  });
}

// What every placement reports, once the pieces are in their units.
function finishPlacement(kit, slots, spill, notKept){
  // Show each selected item once per bag even when several pieces fit there.
  const combine=items=>{
    const grouped=new Map();
    items.forEach(k=>{
      const key=k.id+'|'+!!k.part+'|'+!!k.pinned,previous=grouped.get(key);
      if(previous){previous.vol=+(previous.vol+k.vol).toFixed(2);
        if(!k.part)previous.units=(previous.units||1)+(k.units||1);}
      else grouped.set(key,{...k});
    });
    return [...grouped.values()];
  };
  slots.forEach(s=>s.items=combine(s.items));
  const stranded=[], items={}, food={};
  slots.forEach(s => s.items.forEach(k => {
    if(!k.part && isMustReach(k) && !reachableFor(k, s.pos) && !stranded.some(x => x.item.id === k.id && x.where === s.pos))
      stranded.push({ item:k, where:s.pos });
  }));
  kit.forEach(k => slots.forEach(s => s.items.forEach(x => {
    if(x.id !== k.id) return;
    if(x.part){ food[s.key] = +((food[s.key] || 0) + x.vol).toFixed(2); return; }
    (items[k.id] = items[k.id] || []).push([s.key, x.units || 1, +x.vol.toFixed(2)]);
  })));
  const over = combine(spill);
  return { slots, spill:over, stranded, notKept, items, food,
    overflow:over.map(k => ({ id:k.id, pieces:k.units || 1, litres:k.vol, tooLong:!!k.tooLong })) };
}

// Puts the given kit into one set of units: hand placements, then the pieces in packing order,
// then food in the gaps, then the pairs are balanced.
function placeKit(kit, units){
  const slots = unitOrder(units).map(openSlot);
  const cupboard = usableUnits();
  const tooLong = k => longerThanAny(k, [...cupboard, ...slots]);
  const spill = [], notKept = [], handPlaced = new Set();

  // Hand-placed items go first, whole, in an order that does not depend on the set being tried.
  // If one no longer fits it is reported as not kept and packed normally.
  packingOrder(kit.filter(k => S.pinned && S.pinned[k.id]), cupboard).forEach(k => {
    const key = S.pinned[k.id], L = itemL(k), slot = slots.find(s => s.key === key);
    if(slot && slot.left + 1e-9 >= L && fitsLength(k, slot)){
      slot.items.push({ ...k, vol:L, units:qtyOf(k), pinned:true });
      slot.left = +(slot.left - L).toFixed(2);
      handPlaced.add(k.id);
      return;
    }
    const owned = cupboard.find(u => u.key === key);
    notKept.push({ id:k.id, key, reason:!owned ? 'no bag' : (!fitsLength(k, owned) ? 'too long' : 'no room'),
      needL:L, freeL:slot ? slot.left : null, nowIn:null });
  });

  packingOrder(kit.filter(k => !handPlaced.has(k.id)), slots).flatMap(k =>
    pieceVols(k).map(vol => ({...k,units:1,vol}))
  ).forEach(k => {
    const slot = placePiece(k, slots);
    if(!slot){ spill.push({ ...k, tooLong:tooLong(k) }); return; }
    slot.items.push(k);
    slot.left = +(slot.left - k.vol).toFixed(2);
  });

  fillFood(kit, slots, spill, tooLong);
  rebalancePairs(slots);
  return finishPlacement(kit, slots, spill, notKept);
}

function allocateInto(units){
  const claimed = deckedIds();
  return placeKit(activeKit().filter(k => !claimed.includes(k.id)), units);
}

// Two panniers should not end up 9 kg and 2 kg. Redistribute heaviest-first into
// whichever half is currently lighter, as long as the volume allows it.

function placedKg(k){
  if(k.part){const full=itemL(k);return full>0?itemKg(k)*k.vol/full:itemKg(k);}
  return itemKg(k)*(k.units||qtyOf(k))/qtyOf(k);
}

function weightIn(s){ return s.items.reduce((t,k)=>t+placedKg(k),0); }

function loadByZone(slots){
  const zones={front:0,centre:0,rear:0,body:0};
  slots.forEach(s=>{zones[POSITIONS[s.pos].zone||'centre']+=weightIn(s);});
  deckClaims().forEach(k=>{zones.rear+=itemKg(k);});
  liveBottles().forEach(b=>{zones.centre+=+b.L||0;});
  return zones;
}

// Fresh plans only. Hand-placed items stay in their halves and count towards that half's fill.
function rebalancePairs(slots){
  const groups = {};
  const fill = fillOf;
  slots.forEach(s => { (groups[s.uid] = groups[s.uid] || []).push(s); });
  Object.values(groups).forEach(g => {
    if(g.length !== 2) return;
    const snapshot = g.map(s => ({ items:s.items.slice(), left:s.left }));
    const solid = [...g[0].items, ...g[1].items].filter(k => !k.part && !k.pinned);
    const parts = [...g[0].items, ...g[1].items].filter(k => k.part);
    if(!solid.length) return;
    g.forEach(s => {
      s.items = s.items.filter(k => k.pinned);
      s.left = +(s.cap - s.items.reduce((n,k) => n + k.vol, 0)).toFixed(2);
    });
    let failed = false;
    // Biggest item first, into whichever half is emptiest. Even fill matters as
    // much as even weight — an unbalanced fork is felt in the steering — and
    // weight tracks volume closely enough that one pass settles both.
    solid.sort((a,b) => b.vol - a.vol || placedKg(b) - placedKg(a) || KIT.findIndex(x => x.id === a.id) - KIT.findIndex(x => x.id === b.id)).forEach(k => {
      const cand = g.filter(s => s.left + 1e-9 >= k.vol && fitsLength(k, s))
        .sort((a,b) => fill(a) - fill(b) || weightIn(a) - weightIn(b) || unitCompare(a,b));
      if(!cand.length){ failed = true; return; }
      cand[0].items.push(k); cand[0].left = +(cand[0].left - k.vol).toFixed(2);
    });
    // Food is poured into the emptier half until both are equally full, then split evenly.
    // The old version fell back to "put it in the first bag" and silently overfilled it.
    const shares = new Map();
    parts.forEach(k => {
      const share = shares.get(k.id) || { k, cents:0 };
      share.cents += Math.round(k.vol*100);
      shares.set(k.id, share);
    });
    shares.forEach(({ k, cents }) => {
      let rest = cents;
      const fits = g.filter(s => fitsLength(k, s));
      const add = (s, take) => {
        if(take <= 0) return;
        const had = s.items.find(x => x.id === k.id && x.part);
        if(had) had.vol = +(had.vol + take/100).toFixed(2);
        else s.items.push({ ...k, vol:take/100 });
        s.left = (Math.round(s.left*100)-take)/100;
        rest -= take;
      };
      const room = s => Math.round(s.left*100);
      if(fits.length === 2){
        const [a, b] = fits.slice().sort((p,q) => fill(p) - fill(q) || unitCompare(p,q));
        const usedA = a.cap - a.left, usedB = b.cap - b.left;
        add(a, Math.min(usedA <= usedB ? Math.round((usedB - usedA)*100) : 0, rest, room(a)));
        add(a, Math.min(Math.floor(rest/2), room(a)));
        add(b, Math.min(rest, room(b)));
        add(a, Math.min(rest, room(a)));
      } else fits.forEach(s => add(s, Math.min(rest, room(s))));
      // Food of 0 L has only its weight to place.
      if(!cents && fits.length) fits.slice().sort((p,q) => fill(p) - fill(q) || unitCompare(p,q))[0].items.push({ ...k, vol:0 });
      if(rest > 0 || (!cents && !fits.length)) failed = true;    // no room for it after the shuffle — roll back
    });
    if(failed) g.forEach((s,i) => { s.items = snapshot[i].items; s.left = snapshot[i].left; });
  });
}

// Panniers are a commitment, not a supplement. The rack decision (design 6.3) is a question about
// the bike bags alone: if the kit fits them with real slack, the panniers stay home.
const COMFY_MARGIN = 0.18;

const BULKY = 3;

// The three things a change of bags must not make worse.
const spillOf = r => +r.spill.reduce((n,k) => n + k.vol, 0).toFixed(2);

const backOf = r => +r.slots.filter(s => POSITIONS[s.pos].onBody).reduce((n,s) => n + s.cap - s.left, 0).toFixed(2);

const sealedOf = r => new Set(r.stranded.map(s => s.item.id)).size;

const noWorse = (r, than) => spillOf(r) <= spillOf(than) + 1e-9 && backOf(r) <= backOf(than) + 1e-9;

function rackDecision(bike, racks, handKeys){
  const rack = { panniers:false, setL:null, kitL:kitL(), spareL:null, spareShare:null, fits:null, byHand:false };
  if(!racks.length) return rack;
  if(racks.some(u => handKeys.has(u.key))) return { ...rack, panniers:true, byHand:true };
  const setL = +bike.reduce((n,u) => n + usableL(u), 0).toFixed(2), spareL = +(setL - rack.kitL).toFixed(2);
  const fits = !allocateInto(bike).spill.length;
  return { ...rack, setL, spareL, fits, spareShare:setL > 0 ? spareL / setL : 0,
    panniers:!(fits && setL > 0 && spareL / setL >= COMFY_MARGIN) };
}

function comfortableBags(all, rack, handKeys){
  const kinds = u => POSITIONS[u.pos];
  let chosen = all.filter(u => (u.pos !== 'rack' && !kinds(u).onBody) || (u.pos === 'rack' && rack.panniers) || handKeys.has(u.key));
  let res = allocateInto(chosen);
  const backs = all.filter(u => kinds(u).onBody && !chosen.includes(u));
  if(spillOf(res) > 0 && backs.length){
    const trial = unitOrder(chosen.concat(backs)), r = allocateInto(trial);
    if(spillOf(r) < spillOf(res) - 1e-9){ chosen = trial; res = r; }
  }
  return { chosen, res };
}

function lightweightBags(all, rack, handKeys){
  const kinds = u => POSITIONS[u.pos];
  const bySmall = (a,b) => usableL(a) - usableL(b) || unitCompare(a,b), byLarge = (a,b) => usableL(b) - usableL(a) || unitCompare(a,b);
  const racks = all.filter(u => u.pos === 'rack'), backs = all.filter(u => kinds(u).onBody);
  const reachSmall = all.filter(growsSmall).sort(bySmall);
  const sealedLarge = all.filter(growsSealed).sort(byLarge);
  // Step 1: what must be there.
  const fixed = new Set([...handKeys, ...all.filter(u => u.pos === 'frame').map(u => u.key)]);
  if(rack.panniers && !racks.some(u => fixed.has(u.key))) fixed.add(racks[0].key);
  let chosen = all.filter(u => fixed.has(u.key)), res = allocateInto(chosen);
  // Step 2: grow until nothing overflows.
  for(const u of [...(rack.panniers ? racks : []), ...reachSmall, ...sealedLarge, ...backs]){
    if(spillOf(res) <= 0) break;
    if(chosen.includes(u)) continue;
    chosen = unitOrder([...chosen, u]); res = allocateInto(chosen);
  }
  // Step 3: add the reachable bag that brings the most must-reach items within reach; on a tie, the larger.
  for(let better = true; better;){
    better = false;
    let best = null;
    all.filter(u => kinds(u).accessible && !kinds(u).onBody && u.pos !== 'rack').sort(bySmall).filter(u => !chosen.includes(u)).forEach(u => {
      const set = unitOrder([...chosen, u]), r = allocateInto(set);
      if(sealedOf(r) < sealedOf(res) && noWorse(r, res) && (!best || sealedOf(r) <= sealedOf(best.r))) best = { set, r };
    });
    if(best){ chosen = best.set; res = best.r; better = true; }
  }
  // Step 4: try removing each bag, one at a time, and start again after each removal.
  const pruneRank = u => kinds(u).onBody ? 0 : growsSealed(u) ? 1 : u.pos === 'rack' ? 2 : 3;
  for(let changed = true; changed;){
    changed = false;
    const cands = chosen.filter(u => usableL(u) >= BULKY && !fixed.has(u.key))
      .sort((a,b) => pruneRank(a) - pruneRank(b) || usableL(b) - usableL(a) || unitCompare(b,a));
    for(const u of cands){
      const set = chosen.filter(x => x !== u), r = allocateInto(set);
      if(noWorse(r, res) && sealedOf(r) <= sealedOf(res)){ chosen = set; res = r; changed = true; break; }
    }
  }
  // Step 5: empty bags leave the plan, except the ones that must be there.
  const empties = res.slots.filter(s => !s.items.length && !fixed.has(s.key)).map(s => s.key);
  if(empties.length){ chosen = chosen.filter(u => !empties.includes(u.key)); res = allocateInto(chosen); }
  return { chosen, res };
}

// Which bags a fresh plan uses (design 6.2 to 6.4). The same steps for every order of the bags.
function selectBags(){
  const all = unitOrder(usableUnits());
  const onCupboard = allocateInto(all);
  const handKeys = new Set(onCupboard.slots.filter(s => s.items.some(k => k.pinned)).map(s => s.key));
  const racks = all.filter(u => u.pos === 'rack'), bike = all.filter(u => u.pos !== 'rack' && !POSITIONS[u.pos].onBody);
  const rack = rackDecision(bike, racks, handKeys);
  const { chosen, res } = (S.mode === 'light' ? lightweightBags : comfortableBags)(all, rack, handKeys);
  const unused = all.filter(u => !chosen.includes(u));
  return { ...res, notKept:onCupboard.notKept, chosen:unitOrder(chosen), unused, barely:barelyUsed(res, chosen, handKeys), swapped:null, rack };
}

// Lightly used bags that could also stay home (the plan without that unit, on the same rules).
function barelyUsed(res, chosen, handKeys){
  return S.mode === 'light'
    ? res.slots.filter(s => s.cap > 0.5 && (s.cap - s.left) / s.cap < 0.18 && !handKeys.has(s.key) && s.pos !== 'frame')
      .filter(s => { const r = allocateInto(chosen.filter(u => u.key !== s.key)); return noWorse(r, res) && sealedOf(r) <= sealedOf(res); })
    : [];
}

// The kept plan (design 7.3): the stored plan, updated by five passes after any change.
function keptSelection(stored){
  const all = unitOrder(usableUnits());
  const claimed = deckedIds(), kit = activeKit().filter(k => !claimed.includes(k.id));
  const owned = new Map(all.map(u => [u.key, u]));
  let slots = all.filter(u => stored.inUse.includes(u.key)).map(openSlot);
  const put = (s, x) => { s.items.push(x); s.left = +(s.left - x.vol).toFixed(2); };
  const fits = (s, k, L) => s.left + 1e-9 >= L && fitsLength(k, s);
  const slotOf = key => slots.find(s => s.key === key);
  const solids = packingOrder(kit, slots);
  const spill = [], notKept = [], queue = [], changed = [], pending = [];
  const wholeInto = (s, k) => put(s, { ...k, vol:itemL(k), units:qtyOf(k), pinned:true });
  const queueAll = k => pieceVols(k).forEach(vol => queue.push({ k, vol }));
  // Puts an item back in its stored units, or nothing at all. Fewer pieces leave the last unit in
  // the fixed order first; extra pieces wait for pass 4.
  const keepEntries = (k, entries) => {
    const vols = pieceVols(k), counts = entries.map(e => [e[0], e[1]]);
    let n = counts.reduce((t,e) => t + e[1], 0);
    while(n > vols.length){ const last = counts[counts.length-1]; last[1]--; n--; if(!last[1]) counts.pop(); }
    let at = 0;
    const planned = counts.map(([key, c]) => {
      const vol = +vols.slice(at, at + c).reduce((t,v) => t + v, 0).toFixed(2); at += c;
      return { s:slotOf(key), c, vol };
    });
    if(!planned.every(({ s, vol }) => s && fits(s, k, vol))) return false;
    planned.forEach(({ s, c, vol }) => put(s, { ...k, vol, units:c }));
    vols.slice(at).forEach(vol => queue.push({ k, vol }));
    return true;
  };
  const unchanged = (k, entries) => {
    const vols = pieceVols(k);
    if(entries.reduce((t,e) => t + e[1], 0) !== vols.length) return false;
    let at = 0;
    return entries.every(([, c, litres]) => {
      const sum = vols.slice(at, at + c).reduce((t,v) => t + v, 0); at += c;
      return Math.abs(sum - litres) < 0.005;
    });
  };
  const reportNotKept = (k, key, s) => {
    const unit = owned.get(key);
    notKept.push({ id:k.id, key, reason:!unit ? 'no bag' : (!fitsLength(k, unit) ? 'too long' : 'no room'),
      needL:itemL(k), freeL:s ? s.left : (unit ? usableL(unit) : null), nowIn:null });
  };

  // Pass 1: unchanged items go back where they were.
  solids.forEach(k => {
    const entries = (stored.items[k.id] || []).filter(e => slotOf(e[0]));
    const want = S.pinned && S.pinned[k.id];
    if(want && !(entries.length === 1 && entries[0][0] === want)){ pending.push({ k, entries, want }); return; }
    if(!entries.length){ queueAll(k); return; }
    if(!unchanged(k, entries)){ changed.push({ k, entries, want }); return; }
    if(want){
      if(fits(slotOf(want), k, itemL(k))) wholeInto(slotOf(want), k);
      else changed.push({ k, entries, want });
      return;
    }
    if(!keepEntries(k, entries)) changed.push({ k, entries, want });
  });
  // Pass 2: new hand placements. A unit not in use comes into use; otherwise nothing moves.
  pending.forEach(({ k, entries, want }) => {
    let s = slotOf(want), brought = null;
    if(!s && owned.has(want)){ brought = openSlot(owned.get(want)); s = brought; }
    if(s && fits(s, k, itemL(k))){
      if(brought) slots = unitOrder([...slots, brought]);
      wholeInto(s, k);
      return;
    }
    reportNotKept(k, want, s);
    if(!entries.length || !keepEntries(k, entries)) queueAll(k);
  });
  // Pass 3: changed items stay when they fit beside what passes 1 and 2 placed.
  changed.forEach(({ k, entries, want }) => {
    if(want){
      const s = slotOf(want);
      if(s && fits(s, k, itemL(k))) wholeInto(s, k);
      else { reportNotKept(k, want, s); queueAll(k); }
      return;
    }
    if(!keepEntries(k, entries)) queueAll(k);
  });
  // Bringing in a unit follows the growth order of 6.4 and the plan's rack answer.
  const bring = (k, vol) => {
    const free = all.filter(u => !slotOf(u.key) && usableL(u) + 1e-9 >= vol && fitsLength(k, u));
    const kinds = u => POSITIONS[u.pos];
    const bySmall = (a,b) => usableL(a) - usableL(b) || unitCompare(a,b), byLarge = (a,b) => usableL(b) - usableL(a) || unitCompare(a,b);
    const reachSmall = free.filter(growsSmall).sort(bySmall);
    const sealedLarge = free.filter(growsSealed).sort(byLarge);
    const racks = free.filter(u => u.pos === 'rack'), backs = free.filter(u => kinds(u).onBody);
    const order = slots.some(s => s.pos === 'rack') ? [...racks, ...reachSmall, ...sealedLarge, ...backs] : [...reachSmall, ...sealedLarge, ...racks, ...backs];
    if(!order.length) return null;
    const s = openSlot(order[0]);
    slots = unitOrder([...slots, s]);
    return s;
  };
  // Pass 4: new items, extra pieces, changed items that no longer fit and overflow, in packing order.
  const rank = new Map(solids.map((k,i) => [k.id, i]));
  const tooLong = k => longerThanAny(k, [...all, ...slots]);
  queue.sort((a,b) => rank.get(a.k.id) - rank.get(b.k.id)).forEach(({ k, vol }) => {
    const piece = { ...k, vol, units:1 };
    const s = placePiece(piece, slots, true) || bring(k, vol);
    if(s) put(s, piece);
    else spill.push({ ...piece, tooLong:tooLong(k) });
  });
  // Pass 5: food fills the gaps in the bags in use; a remainder brings in a unit, or overflows.
  fillFood(kit, slots, spill, tooLong, bring);
  const res = finishPlacement(kit, slots, spill, notKept);
  const chosen = all.filter(u => slotOf(u.key));
  const handKeys = new Set(slots.filter(s => s.items.some(k => k.pinned)).map(s => s.key));
  const rack = rackDecision(all.filter(u => u.pos !== 'rack' && !POSITIONS[u.pos].onBody), all.filter(u => u.pos === 'rack'), handKeys);
  return { ...res, chosen, unused:all.filter(u => !slotOf(u.key)), barely:barelyUsed(res, chosen, handKeys), swapped:null,
    rack:{ ...rack, panniers:chosen.some(u => u.pos === 'rack'), freshPanniers:rack.panniers } };
}

// Everything that defines the units: comparing it catches every change of bags in one place (design 7.5).
function planBasis(){
  return { mode:S.mode, rackDeck:!!S.decks.rack,
    units:unitOrder(usableUnits()).map(u => [u.key, u.pos, TOP_ORDER.includes(u.slot) ? u.slot : '', usableL(u), bagMaxLength(u) || null]) };
}

const sameBasis = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The kept plan when the stored plan still describes these units, otherwise a fresh plan.
function placementsSelection(stored){
  if(stored && sameBasis(stored.basis, planBasis())) return keptSelection(stored);
  sources.onSelect?.();
  return selectBags();
}

function planView(A){
  const summary = packingSummary(A);
  const inUse = A.slots.map(s => s.key);
  const units = {}, byPositionKg = {};
  A.slots.forEach(s => {
    const where = POSITIONS[s.pos];
    units[s.key] = { pos:s.pos, mount:TOP_ORDER.includes(s.slot) ? s.slot : '', half:countOf(s) > 1 ? s.idx + 1 : null, usableL:s.cap,
      insideCm:bagMaxLength(s) || null, reachable:!!where.accessible, kind:s.pos === 'rack' ? 'rack' : (where.onBody ? 'pack' : 'bike') };
    byPositionKg[s.pos] = +((byPositionKg[s.pos] || 0) + weightIn(s)).toFixed(2);
  });
  const placed = A.slots.reduce((n, s) => n + weightIn(s), 0);
  const carried = new Set(activeKit().filter(k => !deckedIds().includes(k.id)).map(k => k.id));
  const keptNow = new Set(A.slots.flatMap(s => s.items.filter(k => k.pinned).map(k => k.id)));
  const unusable = S.bags.map(b => ({ b, spec:bagSpec(b) })).filter(x => !x.spec.usable)
    .map(x => ({ uid:x.b.uid, reason:x.spec.reason, ...(x.spec.assumed ? { assumed:true } : {}) }));
  const hand = { kept:[], dormant:[], notKept:A.notKept.map(n => {
    const bag = unusable.find(u => n.key !== null && n.key !== undefined && String(n.key).split('-')[0] === String(u.uid));
    return { ...n, nowIn:(A.items[n.id] || []).map(e => e[0])[0] || null, ...(bag ? { unusableReason:bag.reason } : {}) };
  }) };
  Object.keys(S.pinned || {}).forEach(id => {
    if(keptNow.has(id)) hand.kept.push(id);
    else if(!carried.has(id)) hand.dormant.push(id);
  });
  const noBag = [...new Set(A.spill.filter(isMustReach).map(k => k.id))];
  return { ...A,
    inUse, units, unusable,
    reach:{ outOfReach:[...new Set(A.stranded.map(s => s.item.id))], noBag, rainKitOut:A.stranded.some(s => s.item.rainkit) },
    hand,
    summary:{ mountedL:summary.mounted, spareL:summary.spare, overL:summary.spilled },
    byPositionKg, unplacedKg:+A.spill.reduce((n, k) => n + placedKg(k), 0).toFixed(2), carriedKg:+placed.toFixed(2),
    basis:planBasis(),
    notes:{ replan:null, offer:null } };
}

// Keep centilitres until the final display so small overflows never read as a fit.
function packingSummary(A){
  const mounted=+A.slots.reduce((n,s)=>n+s.cap,0).toFixed(2),kit=kitL();
  const spilled=+A.spill.reduce((n,k)=>n+k.vol,0).toFixed(2);
  const spare=+(mounted-kit).toFixed(1);
  return {mounted,kit,spilled,spare,over:A.spill.length>0,delta:A.spill.length?spilled:-spare};
}

// Loaded touring, not a road race: a bikepacking rig gives up roughly a fifth of
// its flat speed, and every 100 m of climbing costs about 4 km of flat riding.
const PACE = {
  steady:   { hours:4, label:'Steady',   note:'half a day riding, time for the place you are in' },
  sporting: { hours:6, label:'Sporting', note:'a full day on the bike, evenings off' },
  hard:     { hours:8, label:'Hard',     note:'dawn to dusk — the riding is the point' },
};

// A deck is loaded only with kit strapped there (Contract 1). The plan straps the tent, mat and sleeping bag to the rack top (deckClaims) and
// nothing to the bar's bungees, which the rig draws as an empty deck.
function deckLoaded(which){ return which === 'rack' && deckClaims().length > 0; }

// The plan's bags in Contract 1's shape (spec 7.1): what bike.js reads of a plan. Usable bags only, as the plan counts them;
// fills from the packed slots once the kit is known. It only reads the plan. `shape`: the bags alone, empty, at any step (besideShare).
function planBagView(shape = false, A = null){
  if(S.step === 1 && !shape) return null;
  const stage = S.step, items = [], bottles = [];
  const fillOf = u => {
    const s = A && A.slots.find(x => x.key === u.key);
    return s && s.cap > 0 ? +Math.min(1, (s.cap - s.left) / s.cap).toFixed(3) : 0;
  };
  S.bags.forEach(b => {
    if(!bagSpec(b).usable) return;
    if(isBottle(b.pos)){ if(b.slot) bottles.push({ slot:b.slot, L:+b.L || 0.75 }); return; }
    const units = physical(b), item = { pos:b.pos, L:+b.L || 0, fill:units.length > 1 ? units.map(fillOf) : fillOf(units[0]) };
    if(b.pos === 'frame') item.shape = frameShapeIdx(b);
    if(b.pos === 'top' && b.slot) item.slot = b.slot;
    if(units.length > 1) item.pair = true;
    items.push(item);
  });
  const deck = which => hasDeck(which) ? (stage >= 3 && deckLoaded(which) ? 'loaded' : 'empty') : null;
  return { items, decks:{ bar:deck('bar'), rack:deck('rack') }, bottles };
}

// Bottle cages sit ON a tube, long axis parallel to it, offset clear of the tube, at the bolts the bike has (bike.js places
// them). Each cage is its own mount point. Tapping the down-tube cage adds the down-tube cage — not whichever slot happened
// to be free first.
const BOTTLE_SPOTS = {
  st: { pos:'bottle',  defL:0.5,  name:'seat tube',
        where:'On the seat tube, the tighter of the two in-frame mounts' },
  dt: { pos:'bottle',  defL:0.75, name:'down tube',
        where:'On the down tube — the roomiest of the three, so the big bottle goes here' },
  un: { pos:'bottleU', defL:0.5, maxL:0.5, name:'under the down tube',
        where:'Underneath the down tube — clear of the frame bag entirely, but limited by the front wheel' },
};

// The top tube takes two bags: one behind the stem, one up by the saddle.
const TOP_ORDER = ['front','rear'];

// A new bottle's litres: the spot's usual size, or 0.45 L inside the frame of a small full-suspension bike.
function bottleDefaultFor(pos, base){
  const small = bikeFit(S.bikeProfile).bottleDefaultL;
  return small !== null && pos === 'bottle' ? small : base;
}

// Sensible bag preferences for something the user just added, from its
// category and how big it is — same logic the built-in list follows.

function prefFor(cat, L){
  if(cat === 'Sleep')  return ['bar','seat','rack'];
  if(cat === 'Wear')   return L > 1.5 ? ['seat','rack','bar'] : ['seat','rack','frame'];
  if(cat === 'Cook')   return L < 0.4 ? ['frame','top','fork','seat'] : ['frame','fork','rack','seat'];
  if(cat === 'Repair') return ['frame','top','fork','seat'];
  if(cat === 'Power')  return ['top','frame','seat'];
  return L < 0.3 ? ['frame','top','seat'] : ['seat','frame','rack'];
}

/* Bags for a trip whose plan has none (no foundation with bags, and no bag in the plan here): the smallest setup the planner's own rules
   fill. An afternoon ride (afternoonRide) first tries one bottle and the top tube and frame bags (afternoonBags). Otherwise a cage on each in-frame mount the bike has (water) and a top tube bag where it mounts one (the owner's minimum), then the part
   of the planner's own typical setup (frame bag, seat pack, handlebar roll, typicalSetup) with which the frozen selection (freshPlan,
   read only) leaves nothing over, with the fewest must-reach items out of reach, then the phone in one of its own bags (phoneOffPref),
   then the fewest litres; when no such set exists, the
   whole typical setup, and the plan says what is over. The
   bags go into this plan only (and the trip setup made from it): the plan before is kept as a setup, and Undo takes them away. */
/* On a day ride the phone is the map and the emergency call, so it should ride where it is reached (review of PR 92, I3). The frozen
   selection packs it late, after the repair kit, and its MUST_REACH leaves it out; this reads only where that selection put it in a
   trial plan: 1 when the phone is carried and its bag is not one of its own preferred bags (KIT's pref), else 0. */
function phoneOffPref(P){
  const k=kitById('phone'),e=((P && P.items && P.items.phone) || [])[0],u=e && P.units[e[0]];
  return k && u && !k.pref.includes(u.pos) ? 1 : 0;
}

/* An afternoon ride (owner, 9 Nov 2026: "No one on an afternoon ride uses the seat pack. It's always top tube and frame bag, and mostly
   only one, and one bottle of water."): a trip of 0 nights whose riding time (dayRideHours) is within the hard pace's day (PACE.hard,
   8 hours, "dawn to dusk"). Beyond that it is a very long single push, and the proposal below is the touring one. */
function afternoonRide(){ return S.nights === 0 && dayRideHours() <= PACE.hard.hours; }

/* The afternoon ride's bags. A bottle in the frame's triangle gets the frame bag in the planner's half shape (FRAME_PRESETS' "half
   frame", its litres from the bike's own frame fit), which leaves room for the bottle in the drawing too; a full or three-quarter frame
   bag over a bottle is never proposed (owner, 9 Nov 2026: "the frame bag should be fitted accordingly to the bottle"). Without a bottle
   in the triangle, each frame size from the smallest. The top tube bag in its typical size, DAY_TOP_L, never grown to hold more:
   what it does not hold goes in the half-shape frame bag beside the bottle, in the sizes up to DAY_HALF_MAX_L. The order: nothing left at home
   first, then the least essential things of DAY_LEAVE_ORDER one by one ("some not so essential things should be left out"); for each,
   one bag (the top tube bag or the frame bag), then both; the first that leaves nothing over, within it the fewest out of reach, the
   phone in its own bags, the fewest litres. Only when none of those holds the day kit, the seat pack too, with nothing left at home.
   Returns {bags, leave} or null; the frozen selection is only read (local trials). */
// The typical top tube bag (owner, 9 Nov 2026: a top tube bag is usually 1.2 L; a day ride was proposed a 2 L one). A typed size the
// planner takes as any other; the full planner's own new top tube bag keeps POSITIONS.top.defL, which is frozen.
const DAY_TOP_L=1.2;

// What the 1.2 L top tube bag does not hold goes in the frame bag beside the bottle, which grows instead (owner, 9 Nov 2026: the extra
// goes into the frame bag; half frame bags come in about 2.5 to 4.5 L): from the half shape's own size in steps of 0.5 L up to
// DAY_HALF_MAX_L, never above the three-quarter shape's room. Only where the frame's details do not set the half shape's size: with
// them, the frozen bagSpec takes the frame's own figure, so the half shape keeps it.
const DAY_HALF_MAX_L=4.5;

/* What a day ride leaves at home first when the bags beside the bottle cannot hold everything, least essential first, each only when
   the day does not ask for it, and never something the rider chose themselves (kitTouched). Never in it: water, ID and cards, cash, the
   phone, the first aid kit, the repair kit, the rain jacket and the ride snacks. */
const DAY_LEAVE_ORDER=[
  {id:'cap',when:() => true},                                         // cap or buff
  {id:'shades',when:() => !daySunny()},                                // sunglasses, unless the day is sunny (the sunscreen season)
  {id:'gloves',when:c => !(dayRideTemp(c) < 5)},                      // layers the day's weather does not ask for
  {id:'warmers',when:c => !(dayRideTemp(c) < DAY_JACKET_BELOW)},
  {id:'shoecov',when:c => !(dayRideTemp(c) < 5) && !(c.wetChance > 33)},
  {id:'base1',when:() => true},{id:'base2',when:() => true},{id:'socks',when:() => true},
  {id:'rainpants',when:c => !(c.wetChance > 33)},                    // rain trousers when rain is not likely
];

// The sunscreen season of the hemisphere the ride is in (as dayRideKit's sunscreen).
function daySunny(){
  const south = S.southernHemisphere ?? (S.place && S.place.lat < 0);
  const m = south ? (S.month+6)%12 : S.month;
  return m >= 3 && m <= 8;
}

function dayLeavable(){
  const c=tripClimate();
  return c.nightCold == null ? [] : DAY_LEAVE_ORDER.filter(x => x.when(c) && S.kit[x.id] && !S.kitTouched[x.id]).map(x => x.id);
}

function afternoonBags(base,withIds){
  const fit=bikeFit(S.bikeProfile),top=TOP_ORDER.find(sl => fit.topMounts[sl]);
  const tops=top ? [{pos:'top',slot:top,L:DAY_TOP_L}] : [];
  const frames=[];
  if(!fit.frameBag.none){
    const { minShapeIdx, inTriangleCount, frameShapeL } = fork({bags:[...S.bags,...withIds(base)]});
    const min=minShapeIdx(),from=inTriangleCount() > 0 ? 2 : min;   // a bottle in the triangle: the half shape only
    for(let i=from;i <= 2;i++){ const L=frameShapeL(i); if(!frames.some(f => f.L === L)) frames.push({pos:'frame',L,...(i === min ? {} : {shape:i})}); }
    if(from === 2 && !fit.details){
      const cap=Math.min(DAY_HALF_MAX_L,frameShapeL(1));
      for(let L=frameShapeL(2)+0.5;L <= cap+1e-9;L+=0.5) frames.push({pos:'frame',L:+L.toFixed(2),...(min === 2 ? {} : {shape:2})});
    }
  }
  // the top tube bag first, where the bike takes one, and the frame bag beside it only when things are still over (owner, 9 Nov 2026);
  // a bike with no top tube bag mount, the frame bag alone
  const one=tops.length ? tops.map(t => [t]) : frames.map(f => [f]),two=tops.flatMap(t => frames.map(f => [t,f]));
  const best=(group,kit) => group.map(more => {
    const bags=withIds([...base,...more]),all=[...S.bags,...bags],candidate=fork({bags:all,...(kit ? {kit} : {})});
    const trial=candidate.evaluate(null);
    return {bags,over:trial.spill.length,out:trial.reach.outOfReach.length,phone:phoneOffPref(trial),L:candidate.ratedTotal()};
  }).filter(s => !s.over).sort((a,b) => a.out-b.out || a.phone-b.phone || a.L-b.L)[0] || null;
  const leavable=dayLeavable();
  for(let k=0;k <= leavable.length;k++){
    const leave=leavable.slice(0,k),kit=k ? {...S.kit,...Object.fromEntries(leave.map(id => [id,false]))} : null;
    for(const group of [one,two]){ const s=best(group,kit); if(s) return {bags:s.bags,leave}; }
  }
  const seat={pos:'seat',L:POSITIONS.seat.defL};
  const s=best([[seat],...one.map(x => [...x,seat]),...two.map(x => [...x,seat])].map(x => x),null);
  return s ? {bags:s.bags,leave:[]} : null;
}

function proposedTripBags(){
  const fit=bikeFit(S.bikeProfile),uid=n => S.nextUid+n,own=S.bags.filter(b => isBottle(b.pos)),afternoon=afternoonRide();
  // an afternoon ride: one bottle, on the down tube where it mounts (the roomiest), and none added beside a bottle the plan has
  const slots=['st','dt'].filter(sl => fit.cages[sl] && !own.some(b => b.slot === sl));
  const base=(afternoon ? (own.length ? [] : slots.slice(-1)) : slots).map(sl => ({pos:BOTTLE_SPOTS[sl].pos,slot:sl,L:bottleDefaultFor(BOTTLE_SPOTS[sl].pos,BOTTLE_SPOTS[sl].defL)}));
  const withIds=list => list.map((b,i) => ({uid:uid(i),...b}));
  const day=afternoon ? afternoonBags(base,withIds) : null;
  if(day) return day;   // {bags, leave}
  const top=TOP_ORDER.find(sl => fit.topMounts[sl]);
  if(top) base.push({pos:'top',slot:top,L:POSITIONS.top.defL});
  const extras=['frame','seat','bar'].filter(p => p !== 'frame' || !fit.frameBag.none);
  const sizes=fork({bags:[...S.bags,...withIds(base)]});
  const frameL=sizes.frameShapeL(sizes.minShapeIdx());
  const sets=[];
  for(let m=0;m < 1 << extras.length;m++){
    const more=extras.filter((p,i) => m & 1 << i).map(p => ({pos:p,L:p === 'frame' ? frameL : POSITIONS[p].defL}));
    const bags=withIds([...base,...more]),all=[...S.bags,...bags];
    const candidate=fork({bags:all}),trial=candidate.evaluate(null);
    sets.push({bags,over:trial.spill.length,out:trial.reach.outOfReach.length,phone:phoneOffPref(trial),L:candidate.ratedTotal(),n:more.length});
  }
  // nothing over, then the fewest must-reach items out of reach (the selection's own reach rule), then the phone in a bag it is meant
  // for (its own pref: the top tube or frame bag; review of PR 92, I3), then the fewest litres and bags
  const fits=sets.filter(s => !s.over).sort((a,b) => a.out-b.out || a.phone-b.phone || a.L-b.L || a.n-b.n);
  return {bags:(fits[0] || sets[sets.length-1]).bags,leave:[]};
}

function fork(changes){
  return createPlanner({ ...S, ...changes }, sources, KIT);
}

function evaluate(placements){
  return planView(placementsSelection(placements));
}

function trial(changes = {}, fresh = false){
  const next = { ...S, kit:{ ...S.kit } };
  for(const id of [].concat(changes.add || [])) next.kit[id] = true;
  for(const id of [].concat(changes.remove || [])) next.kit[id] = false;
  for(const key of ['kit','bags','decks','nights','mode','qty','pinned','custom','foodMode','sleep','packEff','placements','carried']){
    if(changes[key] !== undefined) next[key] = changes[key];
  }
  return fork(next).evaluate(fresh ? null : next.placements);
}

// Suggest a starting kit and only add bags if no gear bags were supplied.
// The caller decides whether to apply this patch. Never touch ticks, undo,
// storage or navigation while considering a proposal.
function suggest(day){
  const changes = {
    kit:{ ...S.kit }, kitTouched:{ ...S.kitTouched }, custom:{ ...S.custom },
    bags:[...S.bags], nextUid:S.nextUid,
  };
  if(day && afternoonRide() && !S.pockets) changes.pockets = { jersey:true, bib:true };
  const draft = fork(changes);
  draft.applyTripKitDefaults();
  if(day) draft.oneSpareTube();
  const proposal = draft.gearBags().length ? null : draft.proposedTripBags();
  if(proposal){
    for(const id of proposal.leave){ changes.kit[id] = false; changes.kitTouched[id] = true; }
    changes.bags.push(...proposal.bags);
    changes.nextUid = Math.max(changes.nextUid, ...proposal.bags.map(b => b.uid + 1));
  }
  return { changes, proposal };
}

return {
  POSITIONS, POS_ORDER, STRAPPABLE, DECK_CLAIMS, isBottle, KIT, FIT_STYLES, FIT_SIZES, readDecimal,
  round1, isTriangle, normaliseFitSize, normaliseFit, sizeFromNumber, triangleLitres, tripKitDefaults,
  dayRideTemp, DAY_JACKET_BELOW, DAY_TUBE, isDayTube, oneSpareTube, dayRideNeedsBagWater, dayRideKit,
  applyTripKitDefaults, bikeRepairAlternative, camping, MUST_REACH, TIER_1, baseL, baseKg, kitById,
  rigidOf, bagMaxLength, fitsLength, FOOD_CAP, foodDays, qtyOf, itemL, itemKg, LIGHT_DROP, lightDropped,
  POCKETS, POCKET_KG, POCKET_ITEMS, POCKET_ONLY, POCKET_ELSE, pocketsCounted, pocketPlaces, activeKit,
  kitL, kitKg, gearBags, bottles, inTriangleCount, liveBottles, FRAME_PRESETS, FRAME_ESTIMATE, NO_MOUNT,
  NO_ROOM, fitSizeLetter, bikeFit, frameShapeEntry, frameShapeL, seatPackBand, bagSpec, minShapeIdx,
  frameShapeIdx, PACK_EFF, countOf, ratedL, packEff, usableL, besideShare, ratedTotal, physical, hasBarRoll,
  hasDeck, deckClaims, deckedIds, waterL, unitCompare, unitOrder, usableUnits, isMustReach, reachableFor,
  growsSmall, isHeavy, BANK_BAGS, growsSealed, packingGroup, packingOrder, placePiece, fillOf, openSlot,
  pieceVols, longerThanAny, fillFood, finishPlacement, placeKit, allocateInto, placedKg, weightIn,
  loadByZone, rebalancePairs, COMFY_MARGIN, BULKY, spillOf, backOf, sealedOf, noWorse, rackDecision,
  comfortableBags, lightweightBags, selectBags, barelyUsed, keptSelection, planBasis, sameBasis, placementsSelection,
  planView, packingSummary, PACE, deckLoaded, planBagView, BOTTLE_SPOTS, TOP_ORDER, bottleDefaultFor,
  prefFor, phoneOffPref, afternoonRide, DAY_TOP_L, DAY_HALF_MAX_L, DAY_LEAVE_ORDER, daySunny, dayLeavable,
  afternoonBags, proposedTripBags,
  evaluate, trial, suggest,
};
}

// Inputs are plain plan values. Do not retain references to an editor or
// expose its in-memory objects through the result, even for an existing kit.
// A caller supplies normalised planner data. Reject invalid quantities before
// expanding physical pieces, and never silently turn a non-finite value into 0.
function calculatePacking(input, bike){
  const { state, hours, climate, addedKit = [], mode = 'suggest' } = JSON.parse(JSON.stringify(input, (key, value) => {
    if(typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('invalid number for ' + key);
    return value;
  }));
  const within = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
  const measured = c => dataObject(c) && within(c.L,0,100) && within(c.kg,0,100)
    && (c.rigid === undefined || within(c.rigid,0,200));
  if(!['frameKept','normaliseBike','resolveBikeSpec'].every(k => typeof bike?.[k] === 'function'))
    throw new TypeError('missing bicycle geometry');
  if(!dataObject(state) || !Number.isInteger(state.nights) || !within(state.nights,0,30)
    || !within(hours,0,Infinity) || !dataObject(climate) || !['suggest','current','fresh'].includes(mode)
    || !Array.isArray(addedKit) || addedKit.length > 400) throw new RangeError('invalid packing input');
  const KIT = packingCatalogue();
  const S = {
    bags:[], kitTouched:{}, custom:{}, qty:{}, foodMode:2, month:5, decks:{bar:false,rack:false},
    pinned:{}, carried:{}, mode:'comfort', step:1, sleep:'camp', bikeProfile:null,
    ...state, kit:{ ...Object.fromEntries(KIT.map(k => [k.id, !!k.on])), ...state.kit },
  };
  const sources = { dayRideHours:() => hours, tripClimate:() => climate, bikeModule:() => bike };
  const rules = createPlanner(S, sources, KIT);
  if(!Array.isArray(S.bags) || S.bags.length > 32 || !['light','comfort'].includes(S.mode)
    || ![1,2,'all'].includes(S.foodMode) || !['camp','mixed','indoor'].includes(S.sleep)
    || !Number.isInteger(S.month) || !within(S.month,0,11)
    || (S.packEff != null && !within(S.packEff,0.7,1))) throw new RangeError('invalid packing settings');
  const uids = new Set(), mounts = new Set();
  for(const b of S.bags){
    if(!dataObject(b) || !Object.hasOwn(rules.POSITIONS,b.pos) || !Number.isInteger(b.uid)
      || !within(b.uid,1,1e9) || !within(b.L,0,80) || uids.has(b.uid)
      || (b.longestCm !== undefined && !within(b.longestCm,1,200))) throw new RangeError('invalid bag');
    const mounted = rules.isBottle(b.pos) || b.pos === 'top';
    const mount = mounted ? b.slot : b.pos;
    if(mounts.has(mount) || (rules.isBottle(b.pos) && rules.BOTTLE_SPOTS[mount]?.pos !== b.pos)
      || (b.pos === 'top' && !rules.TOP_ORDER.includes(mount))) throw new RangeError('invalid bag mount');
    mounts.add(mount);
    uids.add(b.uid);
  }
  S.nextUid = Math.max(S.nextUid ?? 1, Math.max(0, ...uids) + 1);
  for(const item of addedKit){
    if(!measured(item) || !/^x_[a-z0-9_]{0,80}$/.test(item.id) || rules.kitById(item.id)
      || !['Sleep','Wear','Cook','Repair','Power','Person'].includes(item.cat)
      || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 100) throw new RangeError('invalid kit item');
    const { id, name, cat, L, kg, rigid = 0, comfort = false } = item;
    KIT.push({ id, name, cat, L, kg, rigid, comfort:comfort === true,
      pref:rules.prefFor(cat,L), qtyable:true, added:true, on:false });
  }
  if(!dataObject(S.qty) || !Object.values(S.qty).every(n => Number.isInteger(n) && within(n,1,9))
    || !dataObject(S.custom) || !Object.values(S.custom).every(measured)) throw new RangeError('invalid kit measurements');
  const suggested = mode === 'suggest' ? rules.suggest(S.nights === 0) : null;
  if(suggested) Object.assign(S, suggested.changes);
  const plan = rules.evaluate(mode === 'current' ? S.placements : null);
  const pockets = rules.pocketPlaces(), deck = rules.deckedIds();
  const items = KIT.filter(k => S.kit[k.id] && (!k.camp || rules.camping()) && !rules.lightDropped(k)).map(k => ({
    id:k.id, count:k.perDay ? rules.foodDays() : rules.qtyOf(k), litres:rules.itemL(k), kg:rules.itemKg(k),
  }));
  const view = createPlanner({ ...S, step:3 }, sources, KIT).planBagView(false,plan);
  view.items = view.items.filter(item => {
    const used = plan.slots.filter(s => s.pos === item.pos && (!item.slot || item.slot === s.slot));
    if(!used.length) return false;
    item.L = rules.ratedL(used[0]);
    if(item.pair && used.length === 1){ item.pair = false; item.fill = item.fill[used[0].idx]; }
    return true;
  });
  return {
    view, bags:S.bags, kit:S.kit, qty:S.qty, custom:S.custom, kitTouched:S.kitTouched,
    plan, items, pockets, deck, proposal:suggested?.proposal ?? null,
    kitKg:rules.kitKg(), kitL:rules.kitL(), packEff:rules.packEff(),
    ratedL:+plan.chosen.reduce((sum,b) => sum + rules.ratedL(b),0).toFixed(2),
    availableL:rules.ratedTotal(), bagCount:plan.slots.length, bottles:rules.liveBottles(),
    waterL:rules.waterL(), pocketsEnabled:S.pockets,
  };
}

// General setups belong to one bike. An older planner might have rewritten
// the list without its marks. The companion record wins in that case.
function packingSetup(sets, bike, hasBags, record){
  const marks = record?.app === 'load-check' && record.kind === 'setup-marks' && record.v === 1 ? record.marks : null;
  const flags = s => marks && Object.hasOwn(marks,s.id) && dataObject(marks[s.id]) ? marks[s.id] : s;
  const choices = sets.filter(s => dataObject(s) && flags(s).kind === 'general' &&
    (s.bikeProfile?.id ?? null) === bike && (!hasBags || hasBags(s)));
  const when = s => String(s.updated || s.saved || '');
  return choices.find(s => flags(s).isDefault) || choices.sort((a,b) => when(b).localeCompare(when(a)))[0] || null;
}

// Keep the link and its copy last. The planner checks both before committing.
function kitSourceKeys(id,revision){
  return ['draft','bikeProfile','setups','setups-more:v1','setup-marks:v1','gear:v1','packEff','trip-kit:'+id,'kit-copy:'+revision];
}

export { createPlanner, calculatePacking, packingCatalogue, dataObject, dataNumber, packingSetup, kitSourceKeys };
